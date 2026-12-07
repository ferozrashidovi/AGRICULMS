<?php

use App\Http\Controllers\Accounts;
use App\Http\Controllers\Advisories;
use App\Http\Controllers\CropMarket;
use App\Http\Controllers\Marketplace;
use App\Http\Controllers\OwnerCenter;
use App\Http\Controllers\Workspace;
use App\Http\Middleware\OwnerDemo;
use App\Http\Middleware\ReplayFormSubmission;
use App\Http\Middleware\ThrottleWeather;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

Route::pattern('case', '[0-9]+');
Route::pattern('product', '[0-9]+');
Route::pattern('listing', '[0-9]+');
Route::pattern('enquiry', '[0-9]+');
Route::pattern('order', '[0-9]+');
Route::pattern('notice', '[0-9]+');
Route::pattern('user', '[0-9]+');
Route::pattern('price', '[0-9]+');

Route::post('/register', [Accounts::class, 'register'])->middleware('throttle:8,1');
Route::post('/login', [Accounts::class, 'login'])->middleware('throttle:12,1');
Route::withoutMiddleware(EnsureFrontendRequestsAreStateful::class)->group(function () {
    Route::get('/prices', [Workspace::class, 'prices']);
    Route::get('/weather', [Workspace::class, 'weather'])->middleware(ThrottleWeather::with(30, 1, 'weather:'));
    Route::get('/public/crops', [CropMarket::class, 'publicListings']);
    Route::get('/public/crops/{listing}', [CropMarket::class, 'publicListing']);
    Route::get('/public/inputs', [Marketplace::class, 'publicProducts']);
    Route::get('/public/inputs/{product}', [Marketplace::class, 'publicProduct']);
});

Route::middleware(['auth:sanctum', OwnerDemo::class])->group(function () {
    Route::get('/owner', [OwnerCenter::class, 'index']);
    Route::post('/owner/role', [OwnerCenter::class, 'switch'])->block();
    Route::get('/me', [Accounts::class, 'me']);
    Route::patch('/profile', [Accounts::class, 'profile']);
    Route::post('/logout', [Accounts::class, 'logout']);
    Route::get('/overview', [Workspace::class, 'overview']);
    Route::get('/advisories', [Advisories::class, 'index']);
    Route::post('/advisories', [Advisories::class, 'store'])->middleware(ReplayFormSubmission::class);
    Route::get('/advisories/{case}', [Advisories::class, 'show']);
    Route::post('/advisories/{case}/claim', [Advisories::class, 'claim']);
    Route::post('/advisories/{case}/replies', [Advisories::class, 'reply'])->middleware(ReplayFormSubmission::class);
    Route::get('/products', [Marketplace::class, 'products']);
    Route::get('/products/{product}', [Marketplace::class, 'showProduct']);
    Route::post('/products', [Marketplace::class, 'product'])->middleware(ReplayFormSubmission::class);
    Route::patch('/products/{product}', [Marketplace::class, 'product']);
    Route::get('/orders', [Marketplace::class, 'orders']);
    Route::post('/orders', [Marketplace::class, 'place']);
    Route::get('/orders/{order}', [Marketplace::class, 'order']);
    Route::patch('/orders/{order}', [Marketplace::class, 'transition']);
    Route::get('/listings', [CropMarket::class, 'listings']);
    Route::get('/listings/{listing}', [CropMarket::class, 'showListing']);
    Route::post('/listings', [CropMarket::class, 'listing'])->middleware(ReplayFormSubmission::class);
    Route::patch('/listings/{listing}', [CropMarket::class, 'listing']);
    Route::post('/listings/{listing}/enquiries', [CropMarket::class, 'enquire'])->middleware(ReplayFormSubmission::class);
    Route::get('/enquiries', [CropMarket::class, 'enquiries']);
    Route::get('/enquiries/{enquiry}', [CropMarket::class, 'show']);
    Route::post('/enquiries/{enquiry}/reply', [CropMarket::class, 'reply'])->middleware(ReplayFormSubmission::class);
    Route::get('/notices', [Workspace::class, 'notices']);
    Route::patch('/notices/{notice}', [Workspace::class, 'read']);
    Route::get('/admin/users', [Workspace::class, 'users']);
    Route::patch('/admin/users/{user}', [Workspace::class, 'userStatus']);
    Route::get('/admin/activity', [Workspace::class, 'history']);
    Route::get('/admin/system', [Workspace::class, 'system']);
    Route::post('/admin/prices', [Workspace::class, 'price'])->middleware(ReplayFormSubmission::class);
    Route::patch('/admin/prices/{price}', [Workspace::class, 'price']);
});
