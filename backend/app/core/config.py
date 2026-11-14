from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./data/finsight.db"
    api_prefix: str = "/api/v1"
    max_upload_bytes: int = 10 * 1024 * 1024
    frontend_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    model_config = SettingsConfigDict(env_prefix="FINSIGHT_", env_file=".env", extra="ignore")


settings = Settings()
