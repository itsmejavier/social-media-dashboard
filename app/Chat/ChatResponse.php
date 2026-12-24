<?php

namespace App\Chat;

final readonly class ChatResponse
{
    public function __construct(public string $text)
    {
    }
}
