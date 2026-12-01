# Nenad Utility desktop app: build commands for Windows (run here or from the repository root).
# Needs Node.js 20+ and GNU Make (for example: winget install ezwinports.make).
# Recipes only call node and npm, so they behave the same from cmd, PowerShell or Git Bash.

NODE_MODULES := node_modules/.package-lock.json
RM = node -e "for (const p of process.argv.slice(1)) require('fs').rmSync(p, { recursive: true, force: true })"

.DEFAULT_GOAL := help
.PHONY: help install helper dev start exe portable release clean clean-all

help:
	@echo Nenad Utility
	@echo   make install    install npm dependencies
	@echo   make helper     compile native/bin/NenadHelper.exe and copy the icon set
	@echo   make dev        run in development mode with live reload
	@echo   make start      run the app once
	@echo   make exe        build the installer dist/NenadUtility-Setup-VERSION.exe, removing old builds first
	@echo   make portable   build a single portable exe instead
	@echo   make release V=x.y.z  start a new minor or major version (every push to main already releases the next patch)
	@echo   make clean      remove dist/
	@echo   make clean-all  remove dist/, native/bin/ and src/renderer/vendor/

install: $(NODE_MODULES)

$(NODE_MODULES): package.json package-lock.json
	npm install

helper: $(NODE_MODULES)
	node scripts/prepare.js

dev: $(NODE_MODULES)
	npm run dev

start: $(NODE_MODULES)
	npm start

exe: $(NODE_MODULES) clean
	npm run dist

portable: $(NODE_MODULES) clean
	npm run dist:portable

# Publishing happens in .github/workflows/release.yml once the new version reaches main.
release:
ifndef V
	$(error Usage: make release V=x.y.z)
endif
	npm version $(V) --no-git-tag-version
	git add package.json package-lock.json
	git commit -m "Release $(V)"
	git push

clean:
	$(RM) dist

clean-all: clean
	$(RM) native/bin src/renderer/vendor
