<?php

namespace App\Http\Controllers\Api;

use App\Chat\ChatProviderException;
use App\Http\Controllers\Controller;
use App\Services\ChatService;
use App\Support\SocialMediaFilters;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Throwable;

final class ChatController extends Controller
{
    public function __invoke(Request $request, ChatService $chat): JsonResponse
    {
        try {
            $validated = Validator::make($request->all(), [
                'message' => ['required', 'string', 'min:1', 'max:2000'],
                'history' => ['sometimes', 'array', 'max:10'],
                'history.*' => ['required', 'array:speaker,text'],
                'history.*.speaker' => ['required', 'string', 'in:user,assistant'],
                'history.*.text' => ['required', 'string', 'min:1', 'max:2000'],
                'filters' => ['sometimes', 'array:'.implode(',', array_keys(SocialMediaFilters::definitions()))],
            ])->validate();

            $filterRequest = Request::create('/api/chat', 'GET', $validated['filters'] ?? []);
            $filters = SocialMediaFilters::validate($filterRequest);
            if ($filters instanceof JsonResponse) {
                return $filters;
            }

            $response = $chat->respond(
                $validated['message'],
                $validated['history'] ?? [],
                $filters,
            );

            $payload = ['reply' => $response->text];
            if ($response->truncated) {
                $payload['truncated'] = true;
            }

            return response()->json($payload);
        } catch (ChatProviderException $exception) {
            return response()->json(['message' => $exception->safeMessage], $exception->httpStatus);
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            report($exception);

            return response()->json([
                'message' => 'The chat service is temporarily unavailable. Please try again later.',
            ], 503);
        }
    }
}
