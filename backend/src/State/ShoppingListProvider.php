<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\ShoppingListView;
use App\Security\CurrentHousehold;
use App\Shopping\ShoppingListBuilder;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** @implements ProviderInterface<ShoppingListView> */
final readonly class ShoppingListProvider implements ProviderInterface
{
    public function __construct(
        private ShoppingListBuilder $builder,
        private CurrentHousehold $current,
        private RequestStack $requests,
    ) {
    }

    public function provide(Operation $operation, array $uriVariables = [], array $context = []): ShoppingListView
    {
        $query = $this->requests->getCurrentRequest()?->query;

        return $this->builder->build(
            $this->current->household(),
            self::day($uriVariables['week'] ?? null) ?? throw new NotFoundHttpException('Weeks are YYYY-MM-DD.'),
            $this->current->user()->getLocale(),
            self::day($query?->get('from')),
            self::meals($query?->get('meals')),
        );
    }

    /** @return list<string>|null "id,id" as a list; null (all of them) when absent */
    public static function meals(mixed $value): ?array
    {
        return \is_string($value) ? array_values(array_filter(array_map(trim(...), explode(',', $value)), static fn (string $id): bool => '' !== $id)) : null;
    }

    public static function day(mixed $value): ?\DateTimeImmutable
    {
        return \is_string($value) ? (\DateTimeImmutable::createFromFormat('!Y-m-d', $value) ?: null) : null;
    }
}
