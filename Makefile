DOCKER_COMPOSE_PROD_FILE = docker-compose.prod.yaml
DOCKER_COMPOSE_PROD = docker compose -f $(DOCKER_COMPOSE_PROD_FILE)

.PHONY: prod-build prod-start prod-stop prod-logs

prod-build:
	@$(DOCKER_COMPOSE_PROD) build

prod-start:
	@$(DOCKER_COMPOSE_PROD) up -d

prod-stop:
	@$(DOCKER_COMPOSE_PROD) down

prod-logs:
	@$(DOCKER_COMPOSE_PROD) logs -f

