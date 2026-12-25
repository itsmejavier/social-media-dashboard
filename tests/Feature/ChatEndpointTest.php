<?php

namespace Tests\Feature;

use App\Chat\FakeChatProvider;
use App\Services\ChatContextService;
use Mockery;
use Tests\TestCase;

class ChatEndpointTest extends TestCase
{
    public function test_chat_endpoint_uses_the_fake_provider_and_returns_a_neutral_reply(): void
    {
        config(['chat.provider' => 'fake', 'chat.model' => 'test-model']);

        $context = Mockery::mock(ChatContextService::class);
        $context->shouldReceive('build')->once()->with([])->andReturn([
            'record_count' => 4,
            'kpi' => ['daily_usage' => ['mean' => 3.5, 'n_valid' => 4]],
            'breakdowns' => ['overall_impact' => []],
        ]);
        $this->app->instance(ChatContextService::class, $context);

        $provider = new FakeChatProvider('Fake response for the endpoint test.');
        $this->app->instance(FakeChatProvider::class, $provider);

        $this->postJson('/api/chat', [
            'message' => 'Summarize daily usage.',
            'history' => [
                ['speaker' => 'user', 'text' => 'How many records are there?'],
                ['speaker' => 'assistant', 'text' => 'There are 4 records.'],
            ],
        ])
            ->assertOk()
            ->assertExactJson(['reply' => 'Fake response for the endpoint test.']);

        $this->assertSame('test-model', $provider->lastModel());
        $this->assertSame('system', $provider->lastConversation()[0]->speaker);
        $this->assertStringContainsString('record_count', $provider->lastConversation()[0]->text);
        $this->assertStringContainsString('out-of-scope question', $provider->lastConversation()[0]->text);
        $this->assertStringContainsString('such as income', $provider->lastConversation()[0]->text);
        $this->assertStringContainsString('current DATA CONTEXT is the only source of data', $provider->lastConversation()[0]->text);
        $this->assertSame('Summarize daily usage.', $provider->lastConversation()[3]->text);
    }

    public function test_chat_endpoint_rejects_oversized_message_and_history(): void
    {
        $response = $this->postJson('/api/chat', [
            'message' => str_repeat('x', 2001),
            'history' => array_fill(0, 11, ['speaker' => 'user', 'text' => 'Earlier question.']),
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors(['message', 'history']);
    }

    public function test_chat_endpoint_includes_truncation_status_for_the_client(): void
    {
        config(['chat.provider' => 'fake', 'chat.model' => 'test-model']);

        $context = Mockery::mock(ChatContextService::class);
        $context->shouldReceive('build')->once()->with([])->andReturn([
            'record_count' => 4,
            'kpi' => [],
            'breakdowns' => [],
        ]);
        $this->app->instance(ChatContextService::class, $context);
        $this->app->instance(FakeChatProvider::class, new FakeChatProvider('Partial table.', true));

        $this->postJson('/api/chat', ['message' => 'Show a table comparing all platforms.'])
            ->assertOk()
            ->assertExactJson(['reply' => 'Partial table.', 'truncated' => true]);
    }
}
