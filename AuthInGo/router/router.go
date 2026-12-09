package router

import (
	env "AuthInGo/config/env"
	"AuthInGo/controllers"
	"AuthInGo/middlewares"
	"AuthInGo/utils"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

type Router interface {
	Register(r chi.Router)
}

func SetupRouter(UserRouter Router, RoleRouter Router, OTPRouter *OTPRouter) *chi.Mux {
	chiRouter := chi.NewRouter()

	// chiRouter.Use(middlewares.RequestLogger) // Use the RequestLogger middleware

	chiRouter.Use(middleware.Logger) // Built-in Chi middleware for logging requests

	chiRouter.Use(middlewares.RateLimitMiddleware) // Apply rate limiting middleware

	chiRouter.Get("/ping", controllers.PingHandler)

	// Hotels/rooms: anyone can browse, only admins can modify (hotels, scheduler, room inventory)
	chiRouter.With(middlewares.AdminForWrites).HandleFunc("/hotelservice/*", utils.ProxyToService(env.GetString("HOTEL_SERVICE_URL", ""), "/hotelservice"))

	// Bookings: always authenticated; the proxy forwards the JWT identity as X-User-Id
	chiRouter.With(middlewares.JWTAuthMiddleware).HandleFunc("/bookingservice/*", utils.ProxyToService(env.GetString("BOOKING_SERVICE_URL", ""), "/bookingservice"))

	// Reviews: anyone can read, writing requires login
	chiRouter.With(middlewares.JWTForWrites).HandleFunc("/reviewservice/*", utils.ProxyToService(env.GetString("REVIEW_SERVICE_URL", "http://localhost:3003"), "/reviewservice"))

	UserRouter.Register(chiRouter)
	RoleRouter.Register(chiRouter)
	OTPRouter.Register(chiRouter)

	return chiRouter
}


