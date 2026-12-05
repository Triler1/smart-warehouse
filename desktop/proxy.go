package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"time"
)

const maxBufferedRequestBytes = 1 << 20

func writeAPIError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message})
}

func newAPIProxy(target *url.URL) http.Handler {
	proxy := httputil.NewSingleHostReverseProxy(target)
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = 8 * time.Second
	proxy.Transport = transport
	proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, _ error) {
		writeAPIError(w, http.StatusBadGateway, "Нет соединения с сервером")
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// WKWebView can supply a body without Content-Length. ReverseProxy
		// otherwise drops requests whose ContentLength is zero.
		if r.Body != nil && r.Body != http.NoBody && r.ContentLength <= 0 {
			body, err := io.ReadAll(io.LimitReader(r.Body, maxBufferedRequestBytes+1))
			if err != nil {
				writeAPIError(w, http.StatusBadRequest, "Не удалось прочитать запрос")
				return
			}
			if len(body) > maxBufferedRequestBytes {
				writeAPIError(w, http.StatusRequestEntityTooLarge, "Слишком большой запрос")
				return
			}
			// The backend and Python mock both receive ordinary, length-delimited JSON.
			r.Body = io.NopCloser(bytes.NewReader(body))
			r.ContentLength = int64(len(body))
			r.TransferEncoding = nil
			r.Header.Del("Transfer-Encoding")
			r.Header.Set("Content-Length", strconv.Itoa(len(body)))
		}
		r.Host = target.Host
		proxy.ServeHTTP(w, r)
	})
}
