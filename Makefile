DOCKER_COMPOSE_PROD_FILE = docker-compose.prod.yaml
DOCKER_COMPOSE_PROD = docker compose -f $(DOCKER_COMPOSE_PROD_FILE)

.PHONY: prod-build prod-push prod-start prod-stop prod-logs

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

