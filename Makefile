DOCKER_COMPOSE_dev_FILE = docker-compose.dev.yaml
DOCKER_COMPOSE_PROD = docker compose -f $(DOCKER_COMPOSE_PROD_FILE)

.PHONY: prod-build prod-push prod-start prod-stop prod-logs prod-certs-test prod-nginx-test

prod-build:
	@docker build \
		-t ghcr.io/danielealbano/next-video-chat-app:latest \
		-f infra/prod/docker/Dockerfile .

prod-push:
	@docker push \
		ghcr.io/danielealbano/next-video-chat-app:latest

prod-start:
	@$(DOCKER_COMPOSE_PROD) up -d

prod-stop:
	@$(DOCKER_COMPOSE_PROD) down

prod-logs:
	@$(DOCKER_COMPOSE_PROD) logs -f

dev-generate-certs:
	@echo "Generating self-signed test certificates for the dev environment..."
	@mkdir -p infra/dev/certs
	@openssl req -x509 -newkey rsa:4096 -keyout infra/dev/certs/cert.key -out infra/dev/certs/cert.pem -days 365 -nodes -subj "/CN=localhost"
	@chmod 600 infra/dev/certs/cert.key
	@chmod 644 infra/dev/certs/cert.pem
	@echo "Test certificates generated successfully!"

