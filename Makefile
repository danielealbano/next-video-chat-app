DOCKER_COMPOSE_DEV_FILE = docker-compose.yaml
DOCKER_COMPOSE_DEV = docker compose -f $(DOCKER_COMPOSE_DEV_FILE)
DOCKER_COMPOSE_PROD_FILE = docker-compose.prod.yaml
DOCKER_COMPOSE_PROD = docker compose -f $(DOCKER_COMPOSE_PROD_FILE)

.PHONY: dev-generate-certs dev-start dev-stop dev-logs prod-build prod-push prod-pull prod-start prod-stop prod-logs

prod-build:
	@docker build \
		--load \
		-t ghcr.io/danielealbano/next-video-chat-app:latest \
		-f infra/prod/docker/Dockerfile .

prod-push:
	@docker push \
		ghcr.io/danielealbano/next-video-chat-app:latest

prod-pull:
	@docker pull \
		ghcr.io/danielealbano/next-video-chat-app:latest

prod-start:
	@$(DOCKER_COMPOSE_PROD) up -d

prod-stop:
	@$(DOCKER_COMPOSE_PROD) down

prod-logs:
	@$(DOCKER_COMPOSE_PROD) logs -f

dev-generate-certs:
	@echo "Generating self-signed test certificates for development..."
	@mkdir -p infra/dev/certs
	@openssl req -x509 -newkey rsa:4096 -keyout infra/dev/certs/cert.key -out infra/dev/certs/cert.pem -days 365 -nodes -subj "/CN=localhost"
	@chmod 600 infra/dev/certs/cert.key
	@chmod 644 infra/dev/certs/cert.pem
	@echo "Development certificates generated successfully!"

dev-start:
	@$(DOCKER_COMPOSE_DEV) up -d

dev-stop:
	@$(DOCKER_COMPOSE_DEV) down

dev-logs:
	@$(DOCKER_COMPOSE_DEV) logs -f

