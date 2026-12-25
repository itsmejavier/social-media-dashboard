<?php

namespace Tests\Feature;

use App\Chat\ChatMessage;
use App\Chat\ChatProviderException;
use App\Chat\OpenAiChatProvider;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class OpenAiChatProviderTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config([
            'chat.openai.api_key' => 'fake-openai-test-key',
            'chat.openai.base_url' => 'https://api.openai.com/v1',
            'chat.openai.timeout' => 20,
            'chat.openai.connect_timeout' => 5,
            'chat.openai.max_output_tokens' => 1500,
        ]);
    }

    public function test_it_sends_a_stateless_responses_request_and_extracts_text(): void
    {
        Http::fake([
            'https://api.openai.com/v1/responses' => Http::response([
                'status' => 'completed',
                'output' => [
                    ['type' => 'reasoning', 'summary' => []],
                    [
                        'type' => 'message',
                        'content' => [
                            ['type' => 'output_text', 'text' => 'There are 4,500 records.'],
                        ],
                    ],
                ],
            ]),
        ]);

        $response = (new OpenAiChatProvider())->respond([
            new ChatMessage('system', 'Use only the supplied context.'),
            new ChatMessage('user', 'How many records are there?'),
        ], 'test-model');

        $this->assertSame('There are 4,500 records.', $response->text);
        Http::assertSent(fn (Request $request): bool =>
            $request->url() === 'https://api.openai.com/v1/responses'
            && $request->hasHeader('Authorization', 'Bearer fake-openai-test-key')
            && $request['model'] === 'test-model'
            && $request['instructions'] === 'Use only the supplied context.'
            && $request['max_output_tokens'] === 1500
            && $request['store'] === false
            && ! array_key_exists('conversation', $request->data())
        );
    }

    public function test_it_marks_an_incomplete_max_output_tokens_response_as_truncated(): void
    {
        Http::fake([
            'https://api.openai.com/v1/responses' => Http::response([
                'status' => 'incomplete',
                'incomplete_details' => ['reason' => 'max_output_tokens'],
                'output' => [
                    [
                        'type' => 'message',
                        'content' => [
                            ['type' => 'output_text', 'text' => "| Platform | GPA |\n|---|---:|\n| X (Twitter) | 3.42 |"],
                        ],
                    ],
                ],
            ]),
        ]);

        $response = (new OpenAiChatProvider())->respond([
            new ChatMessage('user', 'Show a table comparing all platforms.'),
        ], 'test-model');

        $this->assertSame("| Platform | GPA |\n|---|---:|\n| X (Twitter) | 3.42 |", $response->text);
        $this->assertTrue($response->truncated);
    }

    public static function providerErrors(): array
    {
        return [
            'invalid key' => [401, 'invalid_api_key', 'credentials are invalid'],
            'depleted quota' => [429, 'insufficient_quota', 'usage limit'],
            'rate limit' => [429, 'rate_limit_exceeded', 'rate limited'],
            'missing model' => [404, 'model_not_found', 'model is unavailable'],
        ];
    }

    #[DataProvider('providerErrors')]
    public function test_it_maps_upstream_errors_to_safe_messages(int $status, string $code, string $expectedText): void
    {
        Http::fake([
            'https://api.openai.com/v1/responses' => Http::response([
                'error' => ['code' => $code, 'type' => 'api_error', 'message' => 'private upstream detail'],
            ], $status),
        ]);

        try {
            (new OpenAiChatProvider())->respond([new ChatMessage('user', 'Hello')], 'test-model');
            $this->fail('Expected the provider to reject the upstream error.');
        } catch (ChatProviderException $exception) {
            $this->assertStringContainsString($expectedText, strtolower($exception->safeMessage));
            $this->assertStringNotContainsString('private upstream detail', $exception->safeMessage);
            $this->assertStringNotContainsString('fake-openai-test-key', $exception->getMessage());
        }
    }

    public function test_it_returns_a_safe_message_for_connection_timeouts(): void
    {
        Http::fake(fn () => throw new ConnectionException('private timeout detail'));

        try {
            (new OpenAiChatProvider())->respond([new ChatMessage('user', 'Hello')], 'test-model');
            $this->fail('Expected the provider to reject the connection failure.');
        } catch (ChatProviderException $exception) {
            $this->assertStringContainsString('too long to respond', strtolower($exception->safeMessage));
            $this->assertStringNotContainsString('private timeout detail', $exception->getMessage());
        }
    }
}
