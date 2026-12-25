<?php

return [
    'provider' => env('CHAT_PROVIDER', 'fake'),
    'model' => env('CHAT_MODEL', 'fake-placeholder'),
    'openai' => [
        'api_key' => env('SOCIAL_OPENAI_API_KEY'),
        'base_url' => 'https://api.openai.com/v1',
        'timeout' => 20,
        'connect_timeout' => 5,
        'max_output_tokens' => (int) env('CHAT_MAX_OUTPUT_TOKENS', 1500),
    ],
];
