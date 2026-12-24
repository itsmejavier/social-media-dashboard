<?php

namespace App\Chat;

use InvalidArgumentException;

final readonly class ChatMessage
{
    public function __construct(
        public string $speaker,
        public string $text,
    ) {
        if (! in_array($speaker, ['system', 'user', 'assistant'], true)) {
            throw new InvalidArgumentException('Unsupported chat speaker.');
        }
    }
}
