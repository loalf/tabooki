# Tabooki: developer commands. Run `make` to list them.
.DEFAULT_GOAL := help
.PHONY: help build up down restart logs ps sh console composer migrate migration user front front-install backoffice backoffice-install www www-install www-build \
        api-types mobile mobile-install mobile-android mobile-ios test phpstan cs cs-fix check prod-up prod-logs

DC      := docker compose
PHP     := $(DC) exec php
CONSOLE := $(PHP) php bin/console
PROD    := docker compose -f compose.yaml -f compose.prod.yaml

# Native toolchains for the Expo app: Android Studio's SDK and bundled Java, and Xcode.app even
# when xcode-select points at the Command Line Tools.
ANDROID_HOME ?= $(HOME)/Library/Android/sdk
MOBILE_ENV   := ANDROID_HOME="$(ANDROID_HOME)" JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" \
                DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer LANG=en_US.UTF-8

help: ## List commands
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

## —— Docker (development) ————————————————————————————————————
build: ## Build the dev images
	$(DC) build --pull

up: ## Start php, worker and database (https://localhost)
	$(DC) up --detach --wait

down: ## Stop everything
	$(DC) down --remove-orphans

restart: down up ## Restart everything

logs: ## Follow logs (e.g. make logs s=worker)
	$(DC) logs --tail=100 --follow $(s)

ps: ## Show running services
	$(DC) ps

sh: ## Shell into the php container
	$(PHP) bash

## —— Symfony ——————————————————————————————————————————————————
console: ## Run a console command, e.g. make console c="debug:router"
	$(CONSOLE) $(c)

composer: ## Run composer, e.g. make composer c="require foo/bar"
	$(PHP) composer $(c)

migration: ## Generate a Doctrine migration from entity changes
	$(CONSOLE) doctrine:migrations:diff --no-interaction

migrate: ## Run pending migrations
	$(CONSOLE) doctrine:migrations:migrate --no-interaction

user: ## Create a user, e.g. make user email=me@example.com name="Me" household="Casa"
	$(DC) exec -it php php bin/console app:user:create "$(email)" --name="$(name)" --household="$(household)"

## —— Frontend —————————————————————————————————————————————————
front-install: ## Install frontend dependencies
	cd frontend && npm install

front: ## Start the Vite dev server (open https://localhost, not :5174)
	cd frontend && npm run dev

api-types: ## Regenerate TypeScript API types (web, mobile, back office) from the OpenAPI spec
	$(CONSOLE) api:openapi:export --no-interaction > frontend/openapi.json
	cp frontend/openapi.json backoffice/openapi.json
	cd frontend && npm run api:types
	cd mobile && npm run api:types
	cd backoffice && npm run api:types

## —— Back office (admin.tabooki.xyz) ——————————————————————————
backoffice-install: ## Install the back office's dependencies
	cd backoffice && npm install

backoffice: ## Start the back office dev server (http://localhost:5176, API through https://localhost)
	cd backoffice && npm run dev

## —— Public site (www.tabooki.xyz) ———————————————————————————
www-install: ## Install the public site's dependencies
	cd www && npm install

www: ## Start the public site's dev server (http://localhost:5177, or https://www.localhost)
	cd www && npm run dev

www-build: ## Type-check and build the public site into www/dist
	cd www && npm run build

## —— Mobile (Expo: iOS, Android, web) ——————————————————————————
mobile-install: ## Install the Expo app's dependencies
	cd mobile && npm install

mobile: ## Start the Expo dev server and the local API proxy (press i / a / w for iOS, Android or web)
	-$(ANDROID_HOME)/platform-tools/adb reverse tcp:8081 tcp:8081 && $(ANDROID_HOME)/platform-tools/adb reverse tcp:8090 tcp:8090
	cd mobile && (node scripts/dev-api-proxy.mjs & trap 'kill $$!' EXIT; $(MOBILE_ENV) npx expo start)

mobile-android: ## Build the app and install it on the Android emulator (then run `make mobile`)
	cd mobile && $(MOBILE_ENV) npx expo run:android --no-bundler

mobile-ios: ## Build the app and install it on the iOS simulator (needs Xcode 26+)
	cd mobile && $(MOBILE_ENV) npx expo run:ios --no-bundler

## —— Quality ——————————————————————————————————————————————————
test: ## Run backend tests
	$(PHP) bash -c 'php bin/console doctrine:database:create --if-not-exists --env=test -q && php bin/console dbal:run-sql --env=test -q "CREATE EXTENSION IF NOT EXISTS vector" && php bin/console doctrine:schema:update --force --complete --env=test -q && php bin/phpunit'

phpstan: ## Static analysis (backend)
	$(PHP) vendor/bin/phpstan analyse --memory-limit=1G

cs: ## Check backend code style
	$(PHP) vendor/bin/php-cs-fixer fix --dry-run --diff

cs-fix: ## Fix backend code style
	$(PHP) vendor/bin/php-cs-fixer fix

check: phpstan cs test ## Run all backend checks, plus frontend typecheck and lint
	cd frontend && npm run typecheck && npm run lint

## —— Production (run on the VPS) ——————————————————————————————
prod-up: ## Build and (re)start production
	$(PROD) up --detach --build --wait

prod-logs: ## Follow production logs
	$(PROD) logs --tail=100 --follow $(s)
