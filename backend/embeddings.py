"""CPU embedding providers and the settings that distinguish their indexes."""
from dataclasses import dataclass
from threading import Lock


@dataclass(frozen=True)
class ModelSpec:
    name: str
    dimensions: int
    minimum: float
    related_minimum: float
    query_prefix: str = ""

    @property
    def index_key(self):
        return f"{self.name}:{self.dimensions}:chunks-v1"


MODELS = {
    "minilm": ModelSpec("sentence-transformers/all-MiniLM-L6-v2", 384, .37, .52),
    "bge": ModelSpec("BAAI/bge-base-en-v1.5", 768, .55, .66,
                     "Represent this sentence for searching relevant passages: "),
}


class Encoder:
    def __init__(self, profile="minilm"):
        self.spec = MODELS[profile]
        self.model = None
        self.lock = Lock()
        self.status = "loading"

    @property
    def ready(self):
        return self.model is not None

    def load(self):
        import torch
        from sentence_transformers import SentenceTransformer

        torch.set_num_threads(4)
        options = dict(device="cpu", model_kwargs={"use_safetensors": True})
        try:
            self.model = SentenceTransformer(self.spec.name, local_files_only=True, **options)
        except OSError:
            self.status = "downloading"
            self.model = SentenceTransformer(self.spec.name, **options)
        if self.model.get_sentence_embedding_dimension() != self.spec.dimensions:
            self.model = None
            raise ValueError("The embedding model returned an unexpected dimension.")
        self.status = "ready"

    def encode(self, texts, *, query=False):
        prompt = self.spec.query_prefix if query else ""
        with self.lock:
            return self.model.encode(texts, prompt=prompt, normalize_embeddings=True,
                                     show_progress_bar=False, batch_size=16).astype("<f4")
