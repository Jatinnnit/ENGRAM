from typing import Annotated
from urllib.parse import urlsplit
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from .vision import MAX_INPUT


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Picture(Input):
    img: str = Field(min_length=1, max_length=MAX_INPUT)


class Memory(Input):
    id: str | None = None
    title: str = Field(max_length=500)
    note: str = Field(default="", max_length=30000)
    next: str = Field(default="", max_length=10000)
    time: int = Field(ge=-8640000000000000, le=8640000000000000)
    urls: list[Annotated[str, Field(max_length=8192)]] = Field(default_factory=list, max_length=100)
    tags: list[Annotated[str, Field(min_length=1, max_length=80)]] = Field(default_factory=list, max_length=30)
    img: str = Field(default="", max_length=MAX_INPUT)
    ocr: str = Field(default="", max_length=50000)

    @field_validator("id")
    @classmethod
    def check_id(cls, value):
        if value is not None and str(UUID(value)) != value:
            raise ValueError("Invalid ID")
        return value

    @field_validator("urls")
    @classmethod
    def check_urls(cls, urls):
        for url in urls:
            u = urlsplit(url)
            if (u.scheme not in ("http", "https") or not u.hostname or u.username is not None
                    or u.password is not None or "\\" in url or any(c.isspace() or ord(c) < 32 for c in url)
                    or (u.port is not None and u.port == 0)):
                raise ValueError("Use HTTP(S) links without credentials.")
        return list(dict.fromkeys(urls))

    @model_validator(mode="after")
    def check_content(self):
        if not self.title.strip() or not (self.urls or self.img):
            raise ValueError("A title and a screenshot or URL are required.")
        if self.ocr and not self.img:
            raise ValueError("OCR requires a screenshot.")
        return self


class Query(Input):
    query: str = Field(min_length=1, max_length=1000)
    demo: bool = False


class Batch(Input):
    rows: list[Memory] = Field(min_length=1, max_length=500)
