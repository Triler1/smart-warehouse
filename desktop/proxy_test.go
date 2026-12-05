package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
)

func TestAPIProxyPreservesTaskJSON(t *testing.T) {
	const body = `{"type":"putaway","product_id":"P0001","from_cell_id":null,"to_cell_id":"A-1-1","planned_quantity":2}`
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		received, err := io.ReadAll(r.Body)
		if err != nil {
			t.Error(err)
		}
		if r.Method != "POST" || r.URL.Path != "/api/tasks" || string(received) != body {
			t.Errorf("request changed: %s %s %s", r.Method, r.URL.Path, received)
		}
		if r.ContentLength != int64(len(body)) || r.Header.Get("Content-Length") != strconv.Itoa(len(body)) {
			t.Errorf("unexpected Content-Length: %d (%q)", r.ContentLength, r.Header.Get("Content-Length"))
		}
		if r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("Content-Type changed: %q", r.Header.Get("Content-Type"))
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"id":1}`))
	}))
	defer backend.Close()

	target, err := url.Parse(backend.URL)
	if err != nil {
		t.Fatal(err)
	}
	proxy := newAPIProxy(target)

	for _, tc := range []struct {
		name   string
		length int64
	}{
		{"normal HTTP", int64(len(body))},
		{"WKWebView without length", 0},
		{"stream with unknown length", -1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/api/tasks", io.NopCloser(strings.NewReader(body)))
			request.ContentLength = tc.length
			request.Header.Set("Content-Type", "application/json")
			if tc.length > 0 {
				request.Header.Set("Content-Length", strconv.FormatInt(tc.length, 10))
			}
			response := httptest.NewRecorder()
			proxy.ServeHTTP(response, request)
			if response.Code != http.StatusCreated || response.Body.String() != `{"id":1}` {
				t.Fatalf("unexpected response: %d %s", response.Code, response.Body.String())
			}
		})
	}
}

func TestAPIProxyPreservesGET(t *testing.T) {
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/api/stocks" {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		_, _ = w.Write([]byte("[]"))
	}))
	defer backend.Close()
	target, err := url.Parse(backend.URL)
	if err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	newAPIProxy(target).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/stocks", nil))
	if response.Code != http.StatusOK || response.Body.String() != "[]" {
		t.Fatalf("unexpected response: %d %s", response.Code, response.Body.String())
	}
}
