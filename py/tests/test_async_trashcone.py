"""Tests for AsyncTrashCone implementation.

Tests the async wrapper around sync TrashCone.
"""

import os
import tempfile
from pathlib import Path

import pytest

from trashcone import AsyncTrashCone, TrashConeConfig


def generate_vector(dimensions: int, seed: int = 0) -> list[float]:
    """Generate deterministic pseudo-random vector."""
    vec: list[float] = []
    s = seed
    for _ in range(dimensions):
        s = (s * 1103515245 + 12345) & 0x7FFFFFFF
        vec.append((s / 0x7FFFFFFF) * 2 - 1)
    return vec


# =============================================================================
# CONSTRUCTOR TESTS
# =============================================================================


class TestAsyncTrashConeConstructor:
    """Tests for AsyncTrashCone initialization."""

    @pytest.mark.asyncio
    async def test_creates_instance(self):
        """AsyncTrashCone creates instance successfully."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            tc = AsyncTrashCone(config)
            assert tc is not None
            await tc.close()


# =============================================================================
# BASIC FUNCTIONALITY TESTS
# =============================================================================


class TestAsyncBasicFunctionality:
    """Basic tests for AsyncTrashCone."""

    @pytest.mark.asyncio
    async def test_store_and_search(self):
        """Basic store and search works."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            result = await db.store(
                "test", {"id": 1, "name": "first"}, [1.0, 0.0, 0.0, 0.0]
            )
            assert result is True

            results = await db.search("test", {}, [1.0, 0.0, 0.0, 0.0])
            assert len(results) == 1
            assert results[0]["id"] == 1

            await db.close()

    @pytest.mark.asyncio
    async def test_store_multiple_documents(self):
        """Store multiple documents sequentially."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            for i in range(5):
                result = await db.store("bulk", {"id": i}, generate_vector(4, i))
                assert result is True

            results = await db.search("bulk", {}, generate_vector(4), top_k=10)
            assert len(results) == 5

            await db.close()

    @pytest.mark.asyncio
    async def test_namespace_isolation(self):
        """Namespaces are isolated."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            await db.store("ns1", {"data": "one"}, [1.0, 0.0, 0.0, 0.0])
            await db.store("ns2", {"data": "two"}, [1.0, 0.0, 0.0, 0.0])

            results_ns1 = await db.search("ns1", {}, [1.0, 0.0, 0.0, 0.0])
            results_ns2 = await db.search("ns2", {}, [1.0, 0.0, 0.0, 0.0])

            assert len(results_ns1) == 1
            assert len(results_ns2) == 1
            assert results_ns1[0]["data"] == "one"
            assert results_ns2[0]["data"] == "two"

            await db.close()

    @pytest.mark.asyncio
    async def test_metadata_filter(self):
        """Metadata filtering works."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            await db.store("test", {"category": "a", "value": 1}, [1.0, 0.0, 0.0, 0.0])
            await db.store("test", {"category": "b", "value": 2}, [1.0, 0.0, 0.0, 0.0])
            await db.store("test", {"category": "a", "value": 3}, [1.0, 0.0, 0.0, 0.0])

            results = await db.search("test", {"category": "a"}, [1.0, 0.0, 0.0, 0.0])
            assert len(results) == 2
            for r in results:
                assert r["category"] == "a"

            await db.close()

    @pytest.mark.asyncio
    async def test_delete(self):
        """Delete works correctly."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            await db.store("test", {"id": 1}, [1.0, 0.0, 0.0, 0.0])
            await db.store("test", {"id": 2}, [1.0, 0.0, 0.0, 0.0])

            await db.delete("test", {"id": 1})

            results = await db.search("test", {}, [1.0, 0.0, 0.0, 0.0])
            assert len(results) == 1
            assert results[0]["id"] == 2

            await db.close()

    @pytest.mark.asyncio
    async def test_store_text_without_embedder_raises(self):
        """store_text raises ValueError without embedder."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=384, base_path=tmpdir)
            db = AsyncTrashCone(config)

            with pytest.raises(ValueError, match="requires an embedder"):
                await db.store_text("test", {"id": 1}, "some text")

    @pytest.mark.asyncio
    async def test_store_text_with_embedder(self):
        """store_text uses embedder to convert text."""

        class MockEmbedder:
            def embed(self, text: str) -> list[float]:
                return [0.1, 0.2, 0.3, 0.4]

        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(
                dimensions=4, base_path=tmpdir, embedder=MockEmbedder()
            )
            db = AsyncTrashCone(config)

            result = await db.store_text("test", {"id": 1}, "some text")
            assert result is True

            await db.close()

    @pytest.mark.asyncio
    async def test_close_without_error(self):
        """Close completes without error."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)
            await db.close()  # Should not raise

    @pytest.mark.asyncio
    async def test_close_idempotent(self):
        """Multiple close calls are safe."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)
            await db.close()
            await db.close()  # Should not raise

    @pytest.mark.asyncio
    async def test_persistence(self):
        """Data persists across sessions."""
        with tempfile.TemporaryDirectory() as tmpdir:
            vec = [1.0, 0.0, 0.0, 0.0]

            # First session
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db1 = AsyncTrashCone(config)
            await db1.store("persist", {"id": "persistent"}, vec)
            await db1.close()

            # Second session
            db2 = AsyncTrashCone(config)
            results = await db2.search("persist", {}, vec)
            await db2.close()

            assert len(results) == 1
            assert results[0]["id"] == "persistent"

    @pytest.mark.asyncio
    async def test_full_crud_lifecycle(self):
        """Full CRUD lifecycle works correctly."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            # Create
            stored = await db.store(
                "lifecycle", {"id": "test", "value": 1}, [0.1, 0.2, 0.3, 0.4]
            )
            assert stored is True

            # Read
            found = await db.search("lifecycle", {"id": "test"}, [0.1, 0.2, 0.3, 0.4])
            assert len(found) == 1
            assert found[0]["value"] == 1

            # Delete
            await db.delete("lifecycle", {"id": "test"})
            deleted = await db.search("lifecycle", {"id": "test"}, [0.1, 0.2, 0.3, 0.4])
            assert len(deleted) == 0

            await db.close()

    @pytest.mark.asyncio
    async def test_top_k_parameter(self):
        """top_k parameter limits results."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            for i in range(5):
                await db.store("test", {"id": i}, generate_vector(4, i))

            results = await db.search("test", {}, generate_vector(4), top_k=2)
            assert len(results) == 2

            await db.close()

    @pytest.mark.asyncio
    async def test_empty_search_results(self):
        """Empty search results handled correctly."""
        with tempfile.TemporaryDirectory() as tmpdir:
            config = TrashConeConfig(dimensions=4, base_path=tmpdir)
            db = AsyncTrashCone(config)

            results = await db.search("nonexistent", {}, [1.0, 0.0, 0.0, 0.0])
            assert results == []

            results = await db.search(
                "test", {"nonexistent": "value"}, [1.0, 0.0, 0.0, 0.0]
            )
            assert results == []

            await db.close()
