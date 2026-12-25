<?php

namespace App\Chat;

use App\Contracts\ChatProvider;

final class FakeChatProvider implements ChatProvider
{
    /** @var list<ChatMessage> */
    private array $lastConversation = [];

    private ?string $lastModel = null;

    public function __construct(
        private readonly string $replyText = 'This is a response from the local fake chat provider.',
        private readonly bool $truncated = false,
    ) {
    }

    /** @param list<ChatMessage> $conversation */
    public function respond(array $conversation, string $model): ChatResponse
    {
        $this->lastConversation = $conversation;
        $this->lastModel = $model;

        return new ChatResponse($this->replyText, $this->truncated);
    }

    /** @return list<ChatMessage> */
    public function lastConversation(): array
    {
        return $this->lastConversation;
    }

    public function lastModel(): ?string
    {
        return $this->lastModel;
    }
}
