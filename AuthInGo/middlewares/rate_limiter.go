package middlewares

import (
	"net"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

// Per-client (IP) rate limiter. Each client gets its own token bucket.
// Configurable via RATE_LIMIT_PER_SEC / RATE_LIMIT_BURST; set RATE_LIMIT_DISABLED=true to turn off (testing).
const clientTTL = 5 * time.Minute

func envFloat(key string, fallback float64) float64 {
	if v, err := strconv.ParseFloat(os.Getenv(key), 64); err == nil && v > 0 {
		return v
	}
	return fallback
}

var (
	clientRate  = rate.Limit(envFloat("RATE_LIMIT_PER_SEC", 100))
	clientBurst = int(envFloat("RATE_LIMIT_BURST", 500))
)

type clientLimiter struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

var (
	clients   = make(map[string]*clientLimiter)
	clientsMu sync.Mutex
)

func init() {
	// Evict idle clients so the map does not grow without bound
	go func() {
		for range time.Tick(time.Minute) {
			clientsMu.Lock()
			for ip, c := range clients {
				if time.Since(c.lastSeen) > clientTTL {
					delete(clients, ip)
				}
			}
			clientsMu.Unlock()
		}
	}()
}

func getLimiter(ip string) *rate.Limiter {
	clientsMu.Lock()
	defer clientsMu.Unlock()

	c, ok := clients[ip]
	if !ok {
		c = &clientLimiter{limiter: rate.NewLimiter(clientRate, clientBurst)}
		clients[ip] = c
	}
	c.lastSeen = time.Now()
	return c.limiter
}

func RateLimitMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("RATE_LIMIT_DISABLED") == "true" {
			next.ServeHTTP(w, r)
			return
		}

		ip, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			ip = r.RemoteAddr
		}

		if !getLimiter(ip).Allow() {
			http.Error(w, "Too many requests - please try again later", http.StatusTooManyRequests)
			return
		}

		next.ServeHTTP(w, r)
	})
}

