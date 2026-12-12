import base64
import unittest

from android_monthly_acceptance import require_local_stack, totp_code


class MonthlyAcceptanceGuardTest(unittest.TestCase):
    def test_only_the_disposable_local_api_and_database_are_allowed(self):
        require_local_stack("http://127.0.0.1:54321", "postgresql://postgres:local@localhost:54322/postgres")
        for api, database in (
            ("https://example.supabase.co", "postgresql://localhost/test"),
            ("http://127.0.0.1:54321", "postgresql://remote.example/test"),
            ("http://localhost:443", "postgresql://localhost/test"),
        ):
            with self.subTest(api=api, database=database), self.assertRaises(AssertionError):
                require_local_stack(api, database)

    def test_real_totp_enrollment_uses_the_rfc6238_sha1_counter(self):
        secret = base64.b32encode(b"12345678901234567890").decode().rstrip("=")
        self.assertEqual(totp_code(secret, at=59), "287082")
        self.assertEqual(totp_code(secret.lower(), at=1111111109), "081804")
        self.assertEqual(totp_code(secret, at=2000000000), "279037")


if __name__ == "__main__":
    unittest.main()
