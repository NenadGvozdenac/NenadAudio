# Nenad Utility: the desktop app lives in app/, the showcase website in website/.
# The app targets run app/Makefile, so `make exe` works from here as well as from app/.

APP_TARGETS := install helper dev start exe portable release clean clean-all

.DEFAULT_GOAL := help
.PHONY: help $(APP_TARGETS) website

help:
	@$(MAKE) --no-print-directory -C app help
	@echo   make website    preview the website on http://localhost:3000

$(APP_TARGETS):
	@$(MAKE) --no-print-directory -C app $@ $(if $(V),V=$(V))

website:
	npx --yes serve website -l 3000
