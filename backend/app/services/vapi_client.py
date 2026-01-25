"""
Minimal Vapi API client.

The backend uses this client to create outbound calls via Vapi.
Authentication is done with a bearer token (API key).
"""

from dataclasses import dataclass

import httpx

@dataclass(frozen=True)
class VapiConfig:
    """Configuration required to call Vapi."""
    api_key: str
    phone_number_id: str
    assistant_id: str

class VapiClient:
    def __init__(self, config: VapiConfig) -> None:
        self._config = config

    async def create_call(self, *, customer_number: str, reminder_message: str) -> dict:
        """
        Create a Vapi call.

        This sends the reminder text as the assistant's firstMessage so the call
        immediately speaks the reminder.
        """
        url = "https://api.vapi.ai/call"
        headers = {"Authorization": f"Bearer {self._config.api_key}"}
        payload = {
            "phoneNumberId": self._config.phone_number_id,
            "assistantId": self._config.assistant_id,
            "customer": {"number": customer_number},
            "assistantOverrides": {"firstMessage": reminder_message},
        }

        async with httpx.AsyncClient(timeout=30) as client:
            res = await client.post(url, headers=headers, json=payload)
            res.raise_for_status()
            return res.json()
