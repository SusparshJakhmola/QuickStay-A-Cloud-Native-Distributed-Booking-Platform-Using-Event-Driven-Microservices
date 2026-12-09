package utils

import (
	"fmt"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
)

func ProxyToService(targetBaseUrl string, pathPrefix string) http.HandlerFunc {
	target, err := url.Parse(targetBaseUrl)

	if err != nil {
		fmt.Println("Error parsing target UR:", err)
		return nil
	}

	proxy := httputil.NewSingleHostReverseProxy(target)

	originalDirector := proxy.Director

	proxy.Director = func(r *http.Request) {
		originalDirector(r)

		originalPath := r.URL.Path

		strippedPath := strings.TrimPrefix(originalPath, pathPrefix)

		r.URL.Path = "/api/v1" + strippedPath

		r.Host = target.Host

		// Never trust identity headers sent by the client; only the JWT-derived values count
		r.Header.Del("X-User-Id")
		r.Header.Del("X-User-Email")

		if userId, ok := r.Context().Value("userID").(string); ok {
			r.Header.Set("X-User-Id", userId)
		}
		if email, ok := r.Context().Value("email").(string); ok {
			r.Header.Set("X-User-Email", email)
		}
	}

	return proxy.ServeHTTP
}

