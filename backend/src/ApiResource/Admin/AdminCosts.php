<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\QueryParameter;
use App\State\Admin\AdminCostsProvider;

/**
 * What the packs' AI calls cost (extraction, translation, facts, embeddings), in US dollars.
 * Households' own costs are on their Costes de IA screen.
 */
#[ApiResource(
    shortName: 'AdminCosts',
    operations: [new Get(
        uriTemplate: '/admin/costs',
        uriVariables: [],
        parameters: ['month' => new QueryParameter(schema: ['type' => 'string', 'pattern' => '^\d{4}-\d{2}$'], description: 'YYYY-MM; this month when left out')],
    )],
    security: "is_granted('ROLE_ADMIN')",
    provider: AdminCostsProvider::class,
)]
final class AdminCosts
{
    #[ApiProperty(identifier: true)]
    public string $month = '';

    public float $total = 0.0;

    public float $previousMonth = 0.0;

    public float $allTime = 0.0;

    /** Links extracted this month (each may take several calls). */
    public int $extractions = 0;

    public int $failed = 0;

    /** Of the extractions this month that gave a recipe. */
    public ?float $perRecipe = null;

    /**
     * By pack, most expensive first. Steps: text, video (video, transcript, images), translation, other.
     *
     * @var list<array{id: string, title: string, extractions: int, text: float, video: float, translation: float, other: float, total: float}>
     */
    #[ApiProperty(schema: ['type' => 'array', 'items' => [
        'type' => 'object', 'required' => ['id', 'title', 'extractions', 'text', 'video', 'translation', 'other', 'total'],
        'properties' => ['id' => ['type' => 'string'], 'title' => ['type' => 'string'], 'extractions' => ['type' => 'integer'], 'text' => ['type' => 'number'], 'video' => ['type' => 'number'], 'translation' => ['type' => 'number'], 'other' => ['type' => 'number'], 'total' => ['type' => 'number']],
    ]])]
    public array $packs = [];

    /**
     * Links that gave no recipe this month.
     *
     * @var list<array{url: string, platform: string, pack: string, message: string|null, cost: float}>
     */
    #[ApiProperty(schema: ['type' => 'array', 'items' => [
        'type' => 'object', 'required' => ['url', 'platform', 'pack', 'message', 'cost'],
        'properties' => ['url' => ['type' => 'string'], 'platform' => ['type' => 'string'], 'pack' => ['type' => 'string'], 'message' => ['type' => ['string', 'null']], 'cost' => ['type' => 'number']],
    ]])]
    public array $failures = [];
}
