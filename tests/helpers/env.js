// Must be imported FIRST by every test file so config is built with test values.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-access-secret-test-access-secret-1234';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-5678';
process.env.GEMINI_API_KEY = 'test-gemini-key';
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.RATE_LIMIT_AUTH = '1000';
process.env.RATE_LIMIT_AI = '1000';
process.env.RATE_LIMIT_GENERAL = '100000';
delete process.env.MONGODB_URI;
delete process.env.EMAIL_HOST;
