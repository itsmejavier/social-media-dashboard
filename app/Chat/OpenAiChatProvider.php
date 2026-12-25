<?php

namespace App\Chat;

use App\Contracts\ChatProvider;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

final class OpenAiChatProvider implements ChatProvider
{
    /** @param list<ChatMessage> $conversation */
    public function respond(array $conversation, string $model): ChatResponse
    {
        $apiKey = config('chat.openai.api_key');
        if (! is_string($apiKey) || trim($apiKey) === '') {
            Log::warning('OpenAI chat request was not sent.', [
                'provider' => 'openai',
                'reason' => 'credentials_not_configured',
            ]);

            throw new ChatProviderException(
                'The chat service is not configured. Please contact the dashboard administrator.',
                503,
                'credentials_not_configured',
            );
        }

        $instructions = [];
        $input = [];
        foreach ($conversation as $message) {
            if (! $message instanceof ChatMessage) {
                throw new ChatProviderException(
                    'The chat service could not process this request.',
                    503,
                    'invalid_internal_message',
                );
            }

            if ($message->speaker === 'system') {
                $instructions[] = $message->text;
            } else {
                $input[] = [
                    'role' => $message->speaker,
                    'content' => $message->text,
                ];
            }
        }

        try {
            $response = Http::withToken($apiKey)
                ->acceptJson()
                ->timeout((int) config('chat.openai.timeout', 20))
                ->connectTimeout((int) config('chat.openai.connect_timeout', 5))
                ->post(rtrim((string) config('chat.openai.base_url'), '/').'/responses', [
                    'model' => $model,
                    'instructions' => implode("\n\n", $instructions),
                    'input' => $input,
                    'max_output_tokens' => (int) config('chat.openai.max_output_tokens', 256),
                    'store' => false,
                ]);
        } catch (ConnectionException) {
            Log::warning('OpenAI chat request failed.', [
                'provider' => 'openai',
                'reason' => 'connection_or_timeout',
            ]);

            throw new ChatProviderException(
                'The chat service took too long to respond. Please try again.',
                503,
                'connection_or_timeout',
            );
        }

        if ($response->failed()) {
            $errorCode = $this->safeCode($response->json('error.code'));
            $errorType = $this->safeCode($response->json('error.type'));
            $status = $response->status();
            $reason = $errorCode ?? $errorType ?? 'http_error';

            Log::warning('OpenAI chat request failed.', [
                'provider' => 'openai',
                'status' => $status,
                'error_code' => $errorCode,
                'error_type' => $errorType,
            ]);

            [$safeMessage, $clientStatus, $logReason] = $this->failureFor($status, $errorCode, $errorType);

            throw new ChatProviderException($safeMessage, $clientStatus, $logReason ?: $reason);
        }

        $payload = $response->json();
        if (! is_array($payload)) {
            $payload = [];
        }
        $isIncomplete = ($payload['status'] ?? null) === 'incomplete';
        $incompleteDetails = $payload['incomplete_details'] ?? [];
        $incompleteReason = is_array($incompleteDetails)
            ? $this->safeCode($incompleteDetails['reason'] ?? null)
            : null;
        $text = $this->extractText($payload['output'] ?? []);

        if ($isIncomplete) {
            Log::warning('OpenAI chat response was incomplete.', [
                'provider' => 'openai',
                'status' => 'incomplete',
                'reason' => $incompleteReason ?? 'unspecified',
            ]);

            return new ChatResponse($text, true);
        }

        if ($text === '') {
            Log::warning('OpenAI chat response contained no text.', [
                'provider' => 'openai',
                'status' => $response->status(),
            ]);

            throw new ChatProviderException(
                'The chat service could not produce a reply. Please try again.',
                503,
                'empty_response',
            );
        }

        return new ChatResponse($text);
    }

    private function extractText(mixed $output): string
    {
        if (! is_array($output)) {
            return '';
        }

        $parts = [];
        foreach ($output as $item) {
            if (! is_array($item) || ($item['type'] ?? null) !== 'message') {
                continue;
            }

            foreach (($item['content'] ?? []) as $content) {
                if (is_array($content)
                    && ($content['type'] ?? null) === 'output_text'
                    && is_string($content['text'] ?? null)) {
                    $parts[] = $content['text'];
                }
            }
        }

        return trim(implode("\n", $parts));
    }

    /** @return array{string, int, string} */
    private function failureFor(int $status, ?string $code, ?string $type): array
    {
        if ($status === 401) {
            return [
                'The chat service credentials are invalid. Please contact the dashboard administrator.',
                503,
                'invalid_credentials',
            ];
        }

        if ($status === 404 && ($code === 'model_not_found' || $type === 'invalid_request_error')) {
            return [
                'The configured chat model is unavailable. Please contact the dashboard administrator.',
                503,
                'model_not_found',
            ];
        }

        $quotaCodes = [
            'insufficient_quota',
            'credit_balance_exhausted',
            'billing_hard_limit_reached',
            'organization_spend_limit_exceeded',
            'project_spend_limit_exceeded',
            'api_key_spend_limit_exceeded',
            'usage_limit_reached',
        ];
        if (in_array($code, $quotaCodes, true) || $type === 'insufficient_quota') {
            return [
                'The chat service has reached its usage limit. Please contact the dashboard administrator.',
                503,
                'quota_exhausted',
            ];
        }

        if ($status === 429) {
            return [
                'The chat service is temporarily rate limited. Please wait and try again.',
                429,
                'rate_limited',
            ];
        }

        return [
            'The chat service is temporarily unavailable. Please try again later.',
            503,
            'upstream_failure',
        ];
    }

    private function safeCode(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $safe = preg_replace('/[^A-Za-z0-9_.-]/', '', substr($value, 0, 80));

        return $safe === '' ? null : $safe;
    }
}
