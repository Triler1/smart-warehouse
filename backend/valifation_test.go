package main

import (
	"database/sql"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNullInt(t *testing.T) {
	if n := nullInt(nil); n.Valid {
		t.Error("nullInt(nil) должен быть Invalid")
	}
	v := 5
	if n := nullInt(&v); !n.Valid || n.Int64 != 5 {
		t.Errorf("nullInt(&5) = %+v, ожидали Valid=5", n)
	}
}

func TestIntPtr(t *testing.T) {
	if p := intPtr(sql.NullInt64{}); p != nil {
		t.Error("intPtr(Invalid) должен вернуть nil")
	}
	p := intPtr(sql.NullInt64{Int64: 7, Valid: true})
	if p == nil || *p != 7 {
		t.Error("intPtr(Valid=7) должен вернуть *7")
	}
}

func TestWriteError(t *testing.T) {
	rr := httptest.NewRecorder()
	writeError(rr, 404, "код не найден")
	if rr.Code != 404 {
		t.Errorf("статус = %d, ожидали 404", rr.Code)
	}
	if !strings.Contains(rr.Body.String(), "код не найден") {
		t.Errorf("тело = %q, ожидали сообщение об ошибке", rr.Body.String())
	}
}
