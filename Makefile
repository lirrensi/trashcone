.PHONY: test build clean

# JavaScript
test-js:
	cd js && pnpm test

build-js:
	cd js && pnpm run build

# Python
test-py:
	cd py && pytest

build-py:
	cd py && pip install build && python -m build

# Both
test: test-js test-py

build: build-js build-py

clean:
	rm -rf js/dist py/build py/*.egg-info
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete 2>/dev/null || true
