<?php

namespace App\Chat;

use App\Contracts\ChatProvider;
use LogicException;

final class ChatProviderResolver
{
    public function resolve(): ChatProvider
    {
        return match (config('chat.provider')) {
            'fake' => app(FakeChatProvider::class),
            default => throw new LogicException('The configured chat provider is unavailable.'),
        };
    }
}
