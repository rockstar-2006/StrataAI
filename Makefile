.PHONY: dev-backend dev-frontend test lint docker-up docker-down

dev-backend:
	cd backend && uvicorn app.main:app --reload --port 8000

dev-frontend:
	cd frontend && npm run dev

test:
	cd backend && pytest -v

lint:
	cd backend && ruff check app tests
	cd frontend && npm run lint

docker-up:
	docker compose up --build

docker-down:
	docker compose down
