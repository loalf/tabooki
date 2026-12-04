<?php

declare(strict_types=1);

namespace App\State\Admin;

use ApiPlatform\Metadata\CollectionOperationInterface;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\Admin\AdminPack;
use App\ApiResource\Admin\AdminPackRecipe;
use App\ApiResource\Admin\AdminPendingChanges;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Repository\PackRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Uid\Uuid;

/** @implements ProviderInterface<AdminPack> */
final readonly class AdminPackProvider implements ProviderInterface
{
    public function __construct(
        private PackRepository $packs,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** @return AdminPack|list<AdminPack> */
    public function provide(Operation $operation, array $uriVariables = [], array $context = []): AdminPack|array
    {
        if ($operation instanceof CollectionOperationInterface) {
            $households = $this->households();

            return array_map(fn (Pack $p): AdminPack => $this->view($p, $households[$p->getId()->toRfc4122()] ?? 0, false), $this->packs->findBy([], ['position' => 'ASC', 'createdAt' => 'ASC']));
        }

        return $this->detail($this->pack($uriVariables['id'] ?? null));
    }

    public function detail(Pack $pack): AdminPack
    {
        $this->entityManager->refresh($pack);

        return $this->view($pack, $this->households()[$pack->getId()->toRfc4122()] ?? 0, true);
    }

    public function pack(mixed $id): Pack
    {
        $id = $id instanceof \Stringable ? (string) $id : $id;
        $pack = \is_string($id) && Uuid::isValid($id) ? $this->packs->find(Uuid::fromString($id)) : null;

        return $pack ?? throw new NotFoundHttpException('Not Found');
    }

    private function view(Pack $pack, int $households, bool $detail): AdminPack
    {
        $recipes = $pack->getRecipes();
        $view = new AdminPack();
        $view->id = $pack->getId()->toRfc4122();
        $view->title = $pack->getTitle();
        $view->description = $pack->getDescription();
        $view->language = $pack->getLanguage()->value;
        $view->cover = null === $pack->getCoverPath() ? null : '/api/media/'.$pack->getCoverPath();
        $view->position = $pack->getPosition();
        $view->status = $pack->getStatus()->value;
        $view->recipeCount = \count($pack->publishedRecipes());
        $view->households = $households;
        $view->changes = \count(array_filter($recipes, static fn (PackRecipe $r): bool => $r->hasChanges()));
        $view->publishedAt = $pack->getPublishedAt();
        if (!$detail) {
            return $view;
        }
        $view->recipes = array_map(AdminPackRecipe::of(...), array_values(array_filter($recipes, static fn (PackRecipe $r): bool => 'retired' !== $r->state())));
        $pending = new AdminPendingChanges();
        foreach ($recipes as $recipe) {
            match ($recipe->state()) {
                'ready' => ++$pending->ready,
                'corrected' => ++$pending->corrected,
                'retiring' => ++$pending->retiring,
                'review' => ++$pending->inReview,
                default => null,
            };
        }
        $pending->households = $households;
        $pending->planned = $this->planned($pack, array_values(array_filter($recipes, static fn (PackRecipe $r): bool => 'retiring' === $r->state())));
        $view->pending = $pending;

        return $view;
    }

    /** @return array<string, int> households that have each pack, by pack id */
    private function households(): array
    {
        $counts = [];
        foreach ($this->entityManager->getConnection()->fetchAllAssociative('SELECT pack_id, COUNT(*) AS n FROM pack_subscription GROUP BY pack_id') as $row) {
            $counts[\is_scalar($row['pack_id']) ? (string) $row['pack_id'] : ''] = is_numeric($row['n']) ? (int) $row['n'] : 0;
        }

        return $counts;
    }

    /**
     * @param list<PackRecipe> $retiring
     *
     * @return list<array{recipe: string, title: string, households: int}>
     */
    private function planned(Pack $pack, array $retiring): array
    {
        $planned = [];
        foreach ($retiring as $packRecipe) {
            $recipe = $packRecipe->recipe();
            if (null === $recipe) {
                continue;
            }
            $households = $this->entityManager->getConnection()->fetchOne(
                'SELECT COUNT(DISTINCT p.household_id) FROM meal_plan_entry e
                   JOIN meal_plan p ON p.id = e.plan_id
                   JOIN pack_subscription s ON s.household_id = p.household_id AND s.pack_id = :pack
                  WHERE e.date >= CURRENT_DATE AND e.cooked IS NOT TRUE AND (e.recipe_id = :recipe OR e.side_id = :recipe)',
                ['pack' => $pack->getId()->toRfc4122(), 'recipe' => $recipe->getId()->toRfc4122()],
            );
            $households = is_numeric($households) ? (int) $households : 0;
            if ($households > 0) {
                $planned[] = ['recipe' => $recipe->getId()->toRfc4122(), 'title' => $recipe->getTitle(), 'households' => $households];
            }
        }

        return $planned;
    }
}
