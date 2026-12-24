<?php

namespace App\Chat;

use RuntimeException;

final class ChatProviderException extends RuntimeException
{
    public function __construct(
        public readonly string $safeMessage,
        public readonly int $httpStatus = 503,
        string $logReason = 'provider_failure',
    ) {
        parent::__construct('Chat provider failure: '.$logReason);
    }
}
