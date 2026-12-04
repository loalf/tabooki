<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use App\Entity\PackReport;
use App\State\Admin\AdminReportProvider;

/** What a household said is wrong with a pack recipe ("Avisar de un error"). */
#[ApiResource(
    shortName: 'AdminReport',
    operations: [
        new GetCollection(uriTemplate: '/admin/reports', paginationEnabled: false, description: 'Open reports, newest first, then the last 50 resolved.'),
        new Post(status: 200, uriTemplate: '/admin/reports/{id}/resolve', input: false, read: false, processor: AdminReportProvider::class, name: 'admin_report_resolve'),
    ],
    security: "is_granted('ROLE_ADMIN')",
    provider: AdminReportProvider::class,
)]
final class AdminReport
{
    #[ApiProperty(identifier: true)]
    public string $id = '';

    /** amount, ingredient, step, photo or other. */
    public string $kind = 'other';

    public ?string $text = null;

    /** @var array{id: string, title: string, thumbnail: string|null} */
    #[ApiProperty(schema: ['type' => 'object', 'required' => ['id', 'title', 'thumbnail'], 'properties' => ['id' => ['type' => 'string'], 'title' => ['type' => 'string'], 'thumbnail' => ['type' => ['string', 'null']]]])]
    public array $recipe = ['id' => '', 'title' => '', 'thumbnail' => null];

    /** @var array{id: string, title: string} */
    #[ApiProperty(schema: ['type' => 'object', 'required' => ['id', 'title'], 'properties' => ['id' => ['type' => 'string'], 'title' => ['type' => 'string']]])]
    public array $pack = ['id' => '', 'title' => ''];

    public string $household = '';

    public ?string $reportedBy = null;

    public ?\DateTimeImmutable $createdAt = null;

    public ?\DateTimeImmutable $resolvedAt = null;

    public static function of(PackReport $report): self
    {
        $view = new self();
        $view->id = $report->getId()->toRfc4122();
        $view->kind = $report->getKind()->value;
        $view->text = $report->getText();
        $recipe = $report->getRecipe();
        $view->recipe = ['id' => $recipe->getId()->toRfc4122(), 'title' => $recipe->getTitle(), 'thumbnail' => $recipe->getSource()?->getThumbnail()];
        $view->pack = ['id' => $report->getPack()->getId()->toRfc4122(), 'title' => $report->getPack()->getTitle()];
        $view->household = $report->getHousehold()->getName();
        $view->reportedBy = $report->getUser()?->getDisplayName();
        $view->createdAt = $report->getCreatedAt();
        $view->resolvedAt = $report->getResolvedAt();

        return $view;
    }
}
