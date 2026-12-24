<?php

namespace App\Contracts;

use App\Chat\ChatMessage;
use App\Chat\ChatResponse;

interface ChatProvider
{
    /** @param list<ChatMessage> $conversation */
    public function respond(array $conversation, string $model): ChatResponse;
}
