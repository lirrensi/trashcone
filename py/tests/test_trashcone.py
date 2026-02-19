"""Comprehensive tests for TrashCone Python implementation.

This test suite covers:
- TrashConeConfig configuration
- TrashCone sync implementation (store, search, delete, close)
- Edge cases and error handling
- Metadata filtering with various types
- Namespace isolation
- Persistence
"""

import json
import math
import tempfile
from pathlib import Path
from typing import Any

import pytest

from trashcone import TrashCone, TrashConeConfig


# =============================================================================
# TEST UTILITIES
# =============================================================================


def generate_vector(dimensions: int, seed: int = 0) -> list[float]:
    """Generate deterministic pseudo-random vector for reproducible tests."""
    vec: list[float] = []
    s = seed
    for _ in range(dimensions):
        s = (s * 1103515245 + 12345) & 0x7FFFFFFF
        vec.append((s / 0x7FFFFFFF) * 2 - 1)
    return vec


# =============================================================================
# FIXTURES
# =============================================================================


@pytest.fixture
def temp_db_path():
    """Create a temporary directory for test database."""
    with tempfile.TemporaryDirectory() as tmpdir:
        yield Path(tmpdir)


@pytest.fixture
def db(temp_db_path):
    """Create a TrashCone instance for testing."""
    config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
    tc = TrashCone(config)
    yield tc
    tc.close()


@pytest.fixture
def db_no_cleanup(temp_db_path):
    """Create a TrashCone instance without automatic cleanup (for persistence tests)."""
    config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
    return TrashCone(config)


# =============================================================================
# CONFIG TESTS
# =============================================================================


class TestTrashConeConfig:
    """Tests for TrashConeConfig initialization."""

    def test_minimal_config_dimensions_only(self):
        """Config with only dimensions should work."""
        config = TrashConeConfig(dimensions=4)
        assert config.dimensions == 4
        assert config.base_path == Path.cwd() / "trashcone"
        assert config.embedder is None

    def test_custom_base_path(self, temp_db_path):
        """Config with custom base_path."""
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
        assert config.base_path == temp_db_path

    def test_base_path_as_path_object(self, temp_db_path):
        """Config accepts Path object for base_path."""
        config = TrashConeConfig(dimensions=4, base_path=temp_db_path)
        assert config.base_path == temp_db_path

    def test_embedder_in_config(self, temp_db_path):
        """Config accepts embedder."""

        class MockEmbedder:
            def embed(self, text: str) -> list[float]:
                return [0.1, 0.2, 0.3, 0.4]

        embedder = MockEmbedder()
        config = TrashConeConfig(
            dimensions=4, base_path=str(temp_db_path), embedder=embedder
        )
        assert config.embedder is embedder

    def test_various_dimension_sizes(self, temp_db_path):
        """Config accepts various dimension sizes."""
        dimensions = [1, 2, 4, 8, 16, 384, 768, 1024, 1536]
        for dim in dimensions:
            config = TrashConeConfig(dimensions=dim, base_path=str(temp_db_path))
            assert config.dimensions == dim


# =============================================================================
# CONSTRUCTOR TESTS
# =============================================================================


class TestTrashConeConstructor:
    """Tests for TrashCone initialization."""

    def test_creates_instance(self, temp_db_path):
        """TrashCone creates instance successfully."""
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
        tc = TrashCone(config)
        assert tc is not None
        tc.close()

    def test_creates_directory(self, temp_db_path):
        """TrashCone creates base directory if it doesn't exist."""
        new_path = temp_db_path / "subdir" / "deeper"
        config = TrashConeConfig(dimensions=4, base_path=str(new_path))
        tc = TrashCone(config)
        assert new_path.exists()
        tc.close()


# =============================================================================
# STORE TESTS
# =============================================================================


class TestStore:
    """Tests for TrashCone.store() method."""

    def test_store_returns_true(self, db):
        """Store returns True on success."""
        result = db.store("test", {"id": 1}, [0.1, 0.2, 0.3, 0.4])
        assert result is True

    def test_store_multiple_documents(self, db):
        """Store multiple documents in same namespace."""
        for i in range(10):
            result = db.store("bulk", {"id": i, "index": i}, generate_vector(4, i))
            assert result is True

    def test_store_different_namespaces(self, db):
        """Store documents in different namespaces."""
        namespaces = ["ns1", "ns2", "ns3"]
        for ns in namespaces:
            result = db.store(ns, {"namespace": ns}, generate_vector(4))
            assert result is True

    def test_store_empty_metadata(self, db):
        """Store with empty metadata dict."""
        result = db.store("empty-meta", {}, generate_vector(4))
        assert result is True

    def test_store_complex_metadata(self, db):
        """Store with complex nested metadata."""
        complex_meta = {
            "id": "complex-1",
            "nested": {"deep": {"value": "found", "array": [1, 2, 3]}},
            "tags": ["tag1", "tag2", "tag3"],
            "count": 42,
            "active": True,
            "nullable": None,
        }
        result = db.store("complex-meta", complex_meta, generate_vector(4))
        assert result is True

    def test_store_metadata_special_characters(self, db):
        """Store with special characters in metadata strings."""
        special_meta = {
            "id": "special-chars",
            "description": "Test with 'quotes' and \"double quotes\" and `backticks`",
            "unicode": "emoji: \U0001f4a9 \U0001f600",
            "newlines": "line1\nline2\r\nline3",
            "tabs": "col1\tcol2\tcol3",
        }
        result = db.store("special-chars", special_meta, generate_vector(4))
        assert result is True

    def test_store_vector_extreme_values(self, db):
        """Store vectors with extreme values."""
        extreme_vectors = [
            [0, 0, 0, 0],  # All zeros
            [1, 1, 1, 1],  # All ones
            [-1, -1, -1, -1],  # All negative ones
            [0.999999, -0.999999, 0.5, -0.5],  # Near boundaries
            [0.000001, -0.000001, 0.000001, 0],  # Very small values
        ]
        for i, vec in enumerate(extreme_vectors):
            result = db.store("extreme", {"vector_id": i}, vec)
            assert result is True

    def test_store_uniform_vector(self, db):
        """Store vector with all same values."""
        result = db.store("uniform", {"id": "uniform"}, [0.5, 0.5, 0.5, 0.5])
        assert result is True

    def test_store_very_long_metadata_string(self, db):
        """Store with very long string in metadata."""
        long_string = "a" * 10000
        result = db.store(
            "long-meta", {"id": "long", "content": long_string}, generate_vector(4)
        )
        assert result is True

    def test_store_metadata_with_numbers_at_boundaries(self, db):
        """Store metadata with number boundary values."""
        boundary_meta = {
            "id": "boundaries",
            "max_int": 2**31 - 1,
            "min_int": -(2**31),
            "large_float": 1.7976931348623157e308,
            "small_float": 2.2250738585072014e-308,
            "zero": 0,
            "negative_zero": -0.0,
        }
        result = db.store("boundaries", boundary_meta, generate_vector(4))
        assert result is True

    def test_store_metadata_boolean_values(self, db):
        """Store with boolean metadata values."""
        db.store("bool-meta", {"id": "true", "flag": True}, [0.1, 0.2, 0.3, 0.4])
        db.store("bool-meta", {"id": "false", "flag": False}, [0.2, 0.3, 0.4, 0.5])

        results = db.search("bool-meta", {}, [0.1, 0.2, 0.3, 0.4])
        assert len(results) == 2

    def test_store_metadata_array_values(self, db):
        """Store with array metadata values."""
        result = db.store(
            "array-meta",
            {"id": "array-test", "items": [1, 2, 3], "tags": ["a", "b", "c"]},
            generate_vector(4),
        )
        assert result is True


# =============================================================================
# STORE_TEXT TESTS
# =============================================================================


class TestStoreText:
    """Tests for TrashCone.store_text() method."""

    def test_store_text_without_embedder_raises(self, temp_db_path):
        """store_text raises ValueError without embedder."""
        config = TrashConeConfig(dimensions=384, base_path=str(temp_db_path))
        db = TrashCone(config)

        with pytest.raises(ValueError, match="requires an embedder"):
            db.store_text("test", {"id": 1}, "some text")

        db.close()

    def test_store_text_with_embedder(self, temp_db_path):
        """store_text uses embedder to convert text."""

        class MockEmbedder:
            def embed(self, text: str) -> list[float]:
                return [0.1, 0.2, 0.3, 0.4]

        config = TrashConeConfig(
            dimensions=4, base_path=str(temp_db_path), embedder=MockEmbedder()
        )
        db = TrashCone(config)

        result = db.store_text("test", {"id": 1}, "some text")
        assert result is True
        db.close()

    def test_store_text_empty_string(self, temp_db_path):
        """store_text handles empty string."""

        class MockEmbedder:
            def embed(self, text: str) -> list[float]:
                return [0.1, 0.2, 0.3, 0.4]

        config = TrashConeConfig(
            dimensions=4, base_path=str(temp_db_path), embedder=MockEmbedder()
        )
        db = TrashCone(config)

        result = db.store_text("test", {"id": 1}, "")
        assert result is True
        db.close()

    def test_store_text_very_long_text(self, temp_db_path):
        """store_text handles very long text."""

        class MockEmbedder:
            def embed(self, text: str) -> list[float]:
                return [0.1, 0.2, 0.3, 0.4]

        config = TrashConeConfig(
            dimensions=4, base_path=str(temp_db_path), embedder=MockEmbedder()
        )
        db = TrashCone(config)

        long_text = "word " * 10000
        result = db.store_text("test", {"id": 1}, long_text)
        assert result is True
        db.close()


# =============================================================================
# SEARCH TESTS
# =============================================================================


class TestSearch:
    """Tests for TrashCone.search() method."""

    @pytest.fixture(autouse=True)
    def setup_data(self, db):
        """Seed test data before each test."""
        db.store(
            "search-test",
            {"id": "doc-1", "category": "A", "score": 0.9},
            [0.1, 0.2, 0.3, 0.4],
        )
        db.store(
            "search-test",
            {"id": "doc-2", "category": "A", "score": 0.8},
            [0.2, 0.3, 0.4, 0.5],
        )
        db.store(
            "search-test",
            {"id": "doc-3", "category": "B", "score": 0.7},
            [0.5, 0.6, 0.7, 0.8],
        )
        db.store(
            "search-test",
            {"id": "doc-4", "category": "B", "score": 0.6},
            [0.9, 0.8, 0.7, 0.6],
        )
        db.store("other-namespace", {"id": "doc-5"}, [0.1, 0.1, 0.1, 0.1])

    def test_search_returns_results_sorted_by_similarity(self, db):
        """Search returns results sorted by similarity (ascending distance)."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4])

        assert len(results) > 0
        # Results should be sorted by score (ascending for cosine distance)
        for i in range(1, len(results)):
            assert results[i]["score"] >= results[i - 1]["score"]

    def test_search_returns_metadata_and_score(self, db):
        """Search results include metadata and score."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4])

        assert len(results) > 0
        assert "score" in results[0]
        assert "id" in results[0]

    def test_search_respects_top_k(self, db):
        """Search respects top_k parameter."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], top_k=2)
        assert len(results) <= 2

    def test_search_filter_by_metadata(self, db):
        """Search filters by metadata."""
        results = db.search("search-test", {"category": "A"}, [0.1, 0.2, 0.3, 0.4])

        assert len(results) > 0
        for r in results:
            assert r["category"] == "A"

    def test_search_empty_filter_returns_all(self, db):
        """Search with empty filter returns all in namespace."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], top_k=100)
        assert len(results) == 4

    def test_search_no_matches_returns_empty(self, db):
        """Search with no matches returns empty list."""
        results = db.search("search-test", {"id": "nonexistent"}, [0.1, 0.2, 0.3, 0.4])
        assert results == []

    def test_search_nonexistent_namespace_returns_empty(self, db):
        """Search in nonexistent namespace returns empty list."""
        results = db.search("nonexistent-namespace", {}, [0.1, 0.2, 0.3, 0.4])
        assert results == []

    def test_search_namespace_isolation(self, db):
        """Search only returns results from specified namespace."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4])

        for r in results:
            assert r["id"] != "doc-5"  # doc-5 is in other-namespace

    def test_search_multiple_filter_conditions(self, db):
        """Search with multiple filter conditions."""
        results = db.search(
            "search-test", {"category": "A", "score": 0.9}, [0.1, 0.2, 0.3, 0.4]
        )

        assert len(results) == 1
        assert results[0]["id"] == "doc-1"

    def test_search_exact_match_first(self, db):
        """Exact match vector returns first with near-zero distance."""
        exact_vec = [0.1, 0.2, 0.3, 0.4]
        results = db.search("search-test", {}, exact_vec, top_k=1)

        assert results[0]["id"] == "doc-1"
        assert results[0]["score"] < 0.01  # Very low distance for exact match

    def test_search_top_k_larger_than_available(self, db):
        """Search with top_k larger than available documents."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], top_k=1000)
        assert len(results) <= 1000

    def test_search_top_k_zero(self, db):
        """Search with top_k=0 returns empty list."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], top_k=0)
        assert len(results) == 0

    def test_search_top_k_one(self, db):
        """Search with top_k=1 returns at most one result."""
        results = db.search("search-test", {}, [0.1, 0.2, 0.3, 0.4], top_k=1)
        assert len(results) <= 1

    def test_search_filter_nonexistent_key(self, db):
        """Search with filter on nonexistent key returns empty."""
        results = db.search(
            "search-test", {"nonexistent": "value"}, [0.1, 0.2, 0.3, 0.4]
        )
        assert results == []


# =============================================================================
# DELETE TESTS
# =============================================================================


class TestDelete:
    """Tests for TrashCone.delete() method."""

    @pytest.fixture(autouse=True)
    def setup_data(self, db):
        """Seed test data before each test."""
        db.store("delete-test", {"id": "doc-1", "category": "A"}, [0.1, 0.2, 0.3, 0.4])
        db.store("delete-test", {"id": "doc-2", "category": "A"}, [0.2, 0.3, 0.4, 0.5])
        db.store("delete-test", {"id": "doc-3", "category": "B"}, [0.5, 0.6, 0.7, 0.8])

    def test_delete_single_document(self, db):
        """Delete a single document by id."""
        result = db.delete("delete-test", {"id": "doc-1"})
        assert result is True

        # Verify deletion
        search_results = db.search("delete-test", {"id": "doc-1"}, [0.1, 0.2, 0.3, 0.4])
        assert search_results == []

    def test_delete_multiple_by_filter(self, db):
        """Delete multiple documents by filter."""
        result = db.delete("delete-test", {"category": "A"})
        assert result is True

        remaining = db.search("delete-test", {}, [0.1, 0.2, 0.3, 0.4])
        assert len(remaining) == 1
        assert remaining[0]["category"] == "B"

    def test_delete_nonexistent_document_returns_true(self, db):
        """Delete returns True even for nonexistent document."""
        result = db.delete("delete-test", {"id": "nonexistent"})
        assert result is True

    def test_delete_nonexistent_namespace_returns_true(self, db):
        """Delete returns True for nonexistent namespace."""
        result = db.delete("nonexistent-namespace", {"id": "any"})
        assert result is True

    def test_delete_namespace_isolation(self, db):
        """Delete only affects specified namespace."""
        db.store("other-ns", {"id": "other-doc"}, [0.1, 0.2, 0.3, 0.4])
        db.delete("delete-test", {"id": "doc-1"})

        results = db.search("other-ns", {}, [0.1, 0.2, 0.3, 0.4])
        assert len(results) == 1

    def test_delete_empty_filter_deletes_all(self, db):
        """Delete with empty filter deletes all in namespace."""
        result = db.delete("delete-test", {})
        assert result is True

        remaining = db.search("delete-test", {}, [0.1, 0.2, 0.3, 0.4])
        assert len(remaining) == 0

    def test_delete_multiple_conditions(self, db):
        """Delete with multiple filter conditions."""
        db.store(
            "multi-delete", {"id": "a1", "cat": "A", "num": 1}, [0.1, 0.2, 0.3, 0.4]
        )
        db.store(
            "multi-delete", {"id": "a2", "cat": "A", "num": 2}, [0.2, 0.3, 0.4, 0.5]
        )
        db.store(
            "multi-delete", {"id": "b1", "cat": "B", "num": 1}, [0.5, 0.6, 0.7, 0.8]
        )

        result = db.delete("multi-delete", {"cat": "A", "num": 1})
        assert result is True

        remaining = db.search("multi-delete", {}, [0.1, 0.2, 0.3, 0.4])
        assert len(remaining) == 2


# =============================================================================
# CLOSE TESTS
# =============================================================================


class TestClose:
    """Tests for TrashCone.close() method."""

    def test_close_without_error(self, temp_db_path):
        """Close completes without error."""
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
        db = TrashCone(config)
        db.close()  # Should not raise

    def test_close_idempotent(self, temp_db_path):
        """Multiple close calls are safe."""
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
        db = TrashCone(config)
        db.close()
        db.close()  # Should not raise

    def test_close_preserves_database_file(self, temp_db_path):
        """Close preserves database file on disk."""
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
        db = TrashCone(config)
        db.store("test", {"id": 1}, [0.1, 0.2, 0.3, 0.4])
        db.close()

        db_path = temp_db_path / "vectors.db"
        assert db_path.exists()


# =============================================================================
# PERSISTENCE TESTS
# =============================================================================


class TestPersistence:
    """Tests for data persistence across sessions."""

    def test_persistence_across_sessions(self, temp_db_path):
        """Data persists across database sessions."""
        vec = [1.0, 0.0, 0.0, 0.0]

        # First session
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))
        db1 = TrashCone(config)
        db1.store("persist", {"id": "persistent"}, vec)
        db1.close()

        # Second session
        db2 = TrashCone(config)
        results = db2.search("persist", {}, vec)
        db2.close()

        assert len(results) == 1
        assert results[0]["id"] == "persistent"

    def test_persistence_multiple_namespaces(self, temp_db_path):
        """Multiple namespaces persist correctly."""
        config = TrashConeConfig(dimensions=4, base_path=str(temp_db_path))

        # First session - store in multiple namespaces
        db1 = TrashCone(config)
        db1.store("ns1", {"data": "one"}, [1.0, 0.0, 0.0, 0.0])
        db1.store("ns2", {"data": "two"}, [0.0, 1.0, 0.0, 0.0])
        db1.close()

        # Second session - verify both namespaces
        db2 = TrashCone(config)
        results_ns1 = db2.search("ns1", {}, [1.0, 0.0, 0.0, 0.0])
        results_ns2 = db2.search("ns2", {}, [0.0, 1.0, 0.0, 0.0])
        db2.close()

        assert len(results_ns1) == 1
        assert results_ns1[0]["data"] == "one"
        assert len(results_ns2) == 1
        assert results_ns2[0]["data"] == "two"


# =============================================================================
# NAMESPACE ISOLATION TESTS
# =============================================================================


class TestNamespaceIsolation:
    """Tests for namespace isolation."""

    def test_namespace_isolation(self, db):
        """Namespaces are completely isolated."""
        vec = [1.0, 0.0, 0.0, 0.0]

        db.store("ns1", {"data": "one"}, vec)
        db.store("ns2", {"data": "two"}, vec)

        results_ns1 = db.search("ns1", {}, vec)
        results_ns2 = db.search("ns2", {}, vec)

        assert len(results_ns1) == 1
        assert len(results_ns2) == 1
        assert results_ns1[0]["data"] == "one"
        assert results_ns2[0]["data"] == "two"

    def test_namespace_with_special_characters(self, db):
        """Namespace can contain special characters."""
        special_ns = "ns-with-special_chars.and.dots"

        result = db.store(special_ns, {"id": "test"}, [0.1, 0.2, 0.3, 0.4])
        assert result is True

        found = db.search(special_ns, {}, [0.1, 0.2, 0.3, 0.4])
        assert len(found) == 1

    def test_delete_isolation(self, db):
        """Delete in one namespace doesn't affect others."""
        db.store("ns-a", {"id": "shared-id", "source": "A"}, [0.1, 0.2, 0.3, 0.4])
        db.store("ns-b", {"id": "shared-id", "source": "B"}, [0.5, 0.6, 0.7, 0.8])

        db.delete("ns-a", {"id": "shared-id"})

        # ns-b should still have the document
        results = db.search("ns-b", {}, [0.5, 0.6, 0.7, 0.8])
        assert len(results) == 1
        assert results[0]["source"] == "B"


# =============================================================================
# EDGE CASE TESTS
# =============================================================================


class TestEdgeCases:
    """Tests for edge cases and boundary conditions."""

    def test_very_similar_vectors(self, db):
        """Handle very similar vectors correctly."""
        db.store("similar", {"id": "base"}, [0.1, 0.2, 0.3, 0.4])
        db.store("similar", {"id": "near-1"}, [0.1001, 0.2001, 0.3001, 0.4001])
        db.store("similar", {"id": "near-2"}, [0.1002, 0.2002, 0.3002, 0.4002])

        results = db.search("similar", {}, [0.1, 0.2, 0.3, 0.4], top_k=3)
        assert len(results) == 3

        # Results should be sorted by distance (ascending)
        for i in range(1, len(results)):
            assert results[i]["score"] >= results[i - 1]["score"]

    def test_vector_precision(self, db):
        """Handle vectors with very small differences."""
        vec1 = [0.1, 0.2, 0.3, 0.4]
        vec2 = [0.1000001, 0.2000001, 0.3000001, 0.4000001]

        db.store("precision", {"id": "vec1"}, vec1)
        db.store("precision", {"id": "vec2"}, vec2)

        results = db.search("precision", {}, vec1, top_k=2)
        assert len(results) == 2

    def test_single_dimension_vectors(self, temp_db_path):
        """Handle single dimension vectors."""
        config = TrashConeConfig(dimensions=1, base_path=str(temp_db_path / "single"))
        db = TrashCone(config)

        db.store("single", {"id": "one"}, [0.5])
        results = db.search("single", {}, [0.5])

        assert len(results) == 1
        db.close()

    def test_high_dimension_vectors(self, temp_db_path):
        """Handle high dimension vectors."""
        high_dim = 512
        config = TrashConeConfig(
            dimensions=high_dim, base_path=str(temp_db_path / "high")
        )
        db = TrashCone(config)

        vec = generate_vector(high_dim, 42)
        db.store("high", {"id": "high-dim"}, vec)
        results = db.search("high", {}, vec)

        assert len(results) == 1
        db.close()

    def test_metadata_with_null_values(self, db):
        """Handle metadata with null values."""
        result = db.store(
            "null-meta",
            {"id": "null-test", "nullable": None, "defined": "value"},
            [0.1, 0.2, 0.3, 0.4],
        )
        assert result is True

    def test_full_crud_lifecycle(self, db):
        """Full CRUD lifecycle works correctly."""
        # Create
        stored = db.store("lifecycle", {"id": "test", "value": 1}, [0.1, 0.2, 0.3, 0.4])
        assert stored is True

        # Read
        found = db.search("lifecycle", {"id": "test"}, [0.1, 0.2, 0.3, 0.4])
        assert len(found) == 1
        assert found[0]["value"] == 1

        # Update (delete + re-insert)
        db.delete("lifecycle", {"id": "test"})
        db.store("lifecycle", {"id": "test", "value": 2}, [0.5, 0.6, 0.7, 0.8])

        updated = db.search("lifecycle", {"id": "test"}, [0.5, 0.6, 0.7, 0.8])
        assert len(updated) == 1
        assert updated[0]["value"] == 2

        # Delete
        db.delete("lifecycle", {"id": "test"})
        deleted = db.search("lifecycle", {"id": "test"}, [0.5, 0.6, 0.7, 0.8])
        assert len(deleted) == 0

    def test_sequential_operations(self, db):
        """Handle sequential operations efficiently."""
        for i in range(20):
            result = db.store("sequential", {"id": f"doc-{i}"}, generate_vector(4, i))
            assert result is True

        # Verify all stored
        stored = db.search("sequential", {}, generate_vector(4), top_k=100)
        assert len(stored) == 20

    def test_bulk_documents(self, db):
        """Handle large number of documents."""
        count = 100

        for i in range(count):
            db.store("bulk", {"id": f"bulk-{i}", "index": i}, generate_vector(4, i))

        results = db.search("bulk", {}, generate_vector(4), top_k=count)
        assert len(results) == count
