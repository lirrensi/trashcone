"""Tests for Embedder class.

Tests configuration, dimension detection, and embedder behavior.
Uses mocking for sentence-transformers to avoid heavy dependencies.
"""

import sys
import pytest
from unittest.mock import MagicMock, patch

from trashcone.embedder import Embedder, DIMENSION_MAP


# =============================================================================
# DIMENSION MAP TESTS
# =============================================================================


class TestDimensionMap:
    """Tests for the DIMENSION_MAP constant."""

    def test_dimension_map_exists(self):
        """DIMENSION_MAP is defined."""
        assert DIMENSION_MAP is not None
        assert isinstance(DIMENSION_MAP, dict)

    def test_dimension_map_common_models(self):
        """Common models have correct dimensions."""
        assert DIMENSION_MAP["sentence-transformers/all-MiniLM-L6-v2"] == 384
        assert DIMENSION_MAP["sentence-transformers/all-MiniLM-L12-v2"] == 384
        assert DIMENSION_MAP["sentence-transformers/all-mpnet-base-v2"] == 768
        assert DIMENSION_MAP["BAAI/bge-small-en-v1.5"] == 384
        assert DIMENSION_MAP["BAAI/bge-base-en-v1.5"] == 768
        assert DIMENSION_MAP["BAAI/bge-large-en-v1.5"] == 1024


# =============================================================================
# CONSTRUCTOR TESTS
# =============================================================================


class TestEmbedderConstructor:
    """Tests for Embedder initialization."""

    def test_default_constructor(self):
        """Embedder creates with default config."""
        embedder = Embedder()
        assert embedder is not None
        embedder.close()

    def test_custom_model(self):
        """Embedder accepts custom model."""
        embedder = Embedder(model="BAAI/bge-large-en-v1.5")
        assert embedder is not None
        embedder.close()

    def test_custom_device(self):
        """Embedder accepts custom device."""
        embedder = Embedder(device="cuda")
        assert embedder is not None
        embedder.close()

    def test_explicit_dimensions(self):
        """Embedder accepts explicit dimensions."""
        embedder = Embedder(dimensions=512)
        assert embedder is not None
        embedder.close()

    def test_all_custom_options(self):
        """Embedder accepts all custom options."""
        embedder = Embedder(
            model="BAAI/bge-large-en-v1.5", device="cpu", dimensions=1024
        )
        assert embedder is not None
        embedder.close()


# =============================================================================
# GET_DIMENSIONS TESTS
# =============================================================================


class TestGetDimensions:
    """Tests for Embedder.get_dimensions() method."""

    def test_default_model_dimensions(self):
        """Default model returns 384 dimensions."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_known_model_dimensions(self):
        """Known models return correct dimensions from map."""
        test_cases = [
            ("sentence-transformers/all-MiniLM-L6-v2", 384),
            ("sentence-transformers/all-MiniLM-L12-v2", 384),
            ("sentence-transformers/all-mpnet-base-v2", 768),
            ("sentence-transformers/all-roberta-large-v1", 1024),
            ("BAAI/bge-small-en-v1.5", 384),
            ("BAAI/bge-base-en-v1.5", 768),
            ("BAAI/bge-large-en-v1.5", 1024),
            ("Xenova/all-MiniLM-L6-v2", 384),
            ("Xenova/all-MiniLM-L12-v2", 384),
        ]

        for model, expected_dim in test_cases:
            embedder = Embedder(model=model)
            assert embedder.get_dimensions() == expected_dim, f"Failed for {model}"
            embedder.close()

    def test_explicit_dimensions_override(self):
        """Explicit dimensions override model defaults."""
        embedder = Embedder(
            model="sentence-transformers/all-MiniLM-L6-v2", dimensions=512
        )
        assert embedder.get_dimensions() == 512
        embedder.close()

    def test_explicit_dimensions_unknown_model(self):
        """Explicit dimensions work for unknown model."""
        embedder = Embedder(model="unknown/model-name", dimensions=256)
        assert embedder.get_dimensions() == 256
        embedder.close()


# =============================================================================
# CLOSE TESTS
# =============================================================================


class TestClose:
    """Tests for Embedder.close() method."""

    def test_close_without_error(self):
        """close() completes without error."""
        embedder = Embedder()
        embedder.close()  # Should not raise

    def test_close_idempotent(self):
        """Multiple close() calls are safe."""
        embedder = Embedder()
        embedder.close()
        embedder.close()  # Should not raise

    def test_close_before_embed(self):
        """close() works before any embed calls."""
        embedder = Embedder()
        embedder.close()  # Should not raise


# =============================================================================
# ERROR HANDLING TESTS
# =============================================================================


class TestErrorHandling:
    """Tests for error handling."""

    def test_embedder_missing_sentence_transformers(self):
        """Raises ImportError when sentence-transformers not installed."""
        embedder = Embedder()

        # Since sentence_transformers is not installed, calling embed should raise
        with pytest.raises(ImportError, match="sentence-transformers is required"):
            embedder.embed("test")

        embedder.close()


# =============================================================================
# EDGE CASE TESTS
# =============================================================================


class TestEdgeCases:
    """Tests for edge cases - config only, not actual embedding."""

    def test_whitespace_only_text_config(self):
        """Embedder can be configured (doesn't test actual embed)."""
        embedder = Embedder()
        # Just verify config works
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_very_long_single_word_config(self):
        """Embedder can be configured for long text."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_mixed_language_text_config(self):
        """Embedder can be configured for multilingual text."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_code_snippets_config(self):
        """Embedder can be configured for code."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_json_string_config(self):
        """Embedder can be configured for JSON."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_markdown_config(self):
        """Embedder can be configured for markdown."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()

    def test_html_config(self):
        """Embedder can be configured for HTML."""
        embedder = Embedder()
        assert embedder.get_dimensions() == 384
        embedder.close()


# =============================================================================
# MOCKED EMBED TESTS
# =============================================================================


class TestEmbedWithMock:
    """Tests for embed() method with mocked sentence_transformers."""

    def test_embed_returns_list_with_mock(self):
        """embed() returns a list of floats when model is mocked."""
        mock_model = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.tolist.return_value = [0.1] * 384
        mock_model.encode.return_value = mock_embedding

        # Mock the module import inside the method
        with patch.dict(sys.modules, {"sentence_transformers": MagicMock()}):
            sys.modules["sentence_transformers"].SentenceTransformer = MagicMock(
                return_value=mock_model
            )

            embedder = Embedder()
            result = embedder.embed("test text")

            assert isinstance(result, list)
            assert all(isinstance(x, float) for x in result)
            embedder.close()

    def test_embed_calls_encode_with_mock(self):
        """embed() calls model.encode with correct params."""
        mock_model = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.tolist.return_value = [0.1] * 384
        mock_model.encode.return_value = mock_embedding

        with patch.dict(sys.modules, {"sentence_transformers": MagicMock()}):
            sys.modules["sentence_transformers"].SentenceTransformer = MagicMock(
                return_value=mock_model
            )

            embedder = Embedder()
            embedder.embed("test text")

            mock_model.encode.assert_called_once_with(
                "test text", normalize_embeddings=True
            )
            embedder.close()

    def test_embed_empty_string_with_mock(self):
        """embed() handles empty string."""
        mock_model = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.tolist.return_value = [0.1] * 384
        mock_model.encode.return_value = mock_embedding

        with patch.dict(sys.modules, {"sentence_transformers": MagicMock()}):
            sys.modules["sentence_transformers"].SentenceTransformer = MagicMock(
                return_value=mock_model
            )

            embedder = Embedder()
            result = embedder.embed("")

            assert isinstance(result, list)
            embedder.close()

    def test_embed_long_text_with_mock(self):
        """embed() handles long text."""
        mock_model = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.tolist.return_value = [0.1] * 384
        mock_model.encode.return_value = mock_embedding

        with patch.dict(sys.modules, {"sentence_transformers": MagicMock()}):
            sys.modules["sentence_transformers"].SentenceTransformer = MagicMock(
                return_value=mock_model
            )

            embedder = Embedder()
            long_text = "word " * 10000
            result = embedder.embed(long_text)

            assert isinstance(result, list)
            embedder.close()

    def test_close_clears_model_with_mock(self):
        """close() clears the loaded model."""
        mock_model = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.tolist.return_value = [0.1] * 384
        mock_model.encode.return_value = mock_embedding

        with patch.dict(sys.modules, {"sentence_transformers": MagicMock()}):
            sys.modules["sentence_transformers"].SentenceTransformer = MagicMock(
                return_value=mock_model
            )

            embedder = Embedder()
            embedder.embed("test")
            embedder.close()

            assert embedder._model is None

    def test_unknown_model_dimension_with_mock(self):
        """Unknown model loads to get dimensions if not explicit."""
        mock_model = MagicMock()
        mock_model.get_sentence_embedding_dimension.return_value = 512

        with patch.dict(sys.modules, {"sentence_transformers": MagicMock()}):
            sys.modules["sentence_transformers"].SentenceTransformer = MagicMock(
                return_value=mock_model
            )

            embedder = Embedder(model="unknown/model")
            dims = embedder.get_dimensions()
            assert dims == 512
            embedder.close()
