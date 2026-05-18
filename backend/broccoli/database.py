from broccoli.schemas import UserSchema


class UserDatabaseClient:
    def __init__(self, user: UserSchema) -> None:
        self._user = user
        self._request_count = 0

    @property
    def get_current_api_usage(self) -> int:
        return self._request_count

    def increment_daily_request(self) -> None:
        self._request_count += 1
