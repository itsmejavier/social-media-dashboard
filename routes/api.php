<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\ChartController;
use App\Http\Controllers\Api\ChatController;
use App\Http\Controllers\Api\FilterOptionsController;
use App\Http\Controllers\Api\KpiController;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

Route::get('/social-media/kpi', KpiController::class);
Route::get('/social-media/filters', FilterOptionsController::class);
Route::get('/social-media/charts/{name}', [ChartController::class, 'show']);
Route::post('/chat', ChatController::class)->middleware('throttle:10,1');
