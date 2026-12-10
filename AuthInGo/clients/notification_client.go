package clients

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"time"
)

// NotificationClient handles communication with the notification service
type NotificationClient interface {
	SendOTPEmail(email, otpCode, purpose string) error
	SendWelcomeEmail(email, username string) error
}

type NotificationClientImpl struct {
	baseURL string
}

// NotificationDto represents the structure for notification service API
type NotificationDto struct {
	To         string                 `json:"to"`
	Subject    string                 `json:"subject"`
	TemplateId string                 `json:"templateId"`
	Params     map[string]interface{} `json:"params"`
}

func NewNotificationClient(baseURL string) NotificationClient {
	return &NotificationClientImpl{
		baseURL: baseURL,
	}
}

func (n *NotificationClientImpl) SendOTPEmail(email, otpCode, purpose string) error {
	notificationPayload := NotificationDto{
		To:         email,
		Subject:    getEmailSubject(purpose),
		TemplateId: getTemplateId(purpose),
		Params: map[string]interface{}{
			"email":   email,
			"otp":     otpCode,
			"purpose": purpose,
		},
	}

	return n.sendNotification(notificationPayload)
}

func (n *NotificationClientImpl) SendWelcomeEmail(email, username string) error {
	notificationPayload := NotificationDto{
		To:         email,
		Subject:    "Welcome to Booking App",
		TemplateId: "Welcome",
		Params: map[string]interface{}{
			"name":    username,
			"appName": "Booking App",
		},
	}

	return n.sendNotification(notificationPayload)
}

func (n *NotificationClientImpl) sendNotification(notificationPayload NotificationDto) error {
	jsonPayload, err := json.Marshal(notificationPayload)
	if err != nil {
		return fmt.Errorf("failed to marshal notification payload: %v", err)
	}

	req, err := http.NewRequest(
		http.MethodPost,
		fmt.Sprintf("%s/api/v1/notifications/send", n.baseURL),
		bytes.NewBuffer(jsonPayload),
	)
	if err != nil {
		return fmt.Errorf("failed to build notification request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-internal-api-key", os.Getenv("INTERNAL_API_KEY"))

	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return fmt.Errorf("failed to send HTTP request to notification service: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("notification service returned status: %d", resp.StatusCode)
	}

	return nil
}

// getEmailSubject returns appropriate email subject based on purpose
func getEmailSubject(purpose string) string {
	switch purpose {
	case "email_verification":
		return "Email Verification - Your OTP Code"
	case "password_reset":
		return "Password Reset - Your OTP Code"
	default:
		return "Your OTP Code"
	}
}

// getTemplateId returns appropriate template ID based on purpose
func getTemplateId(purpose string) string {
	switch purpose {
	case "email_verification":
		return "email_verification_otp"
	case "password_reset":
		return "password_reset_otp"
	default:
		return "generic_otp"
	}
}

