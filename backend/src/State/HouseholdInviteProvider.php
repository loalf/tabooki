<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\HouseholdInviteView;
use App\Household\Invites;
use App\Security\CurrentHousehold;

/** @implements ProviderInterface<HouseholdInviteView> */
final readonly class HouseholdInviteProvider implements ProviderInterface
{
    public function __construct(private Invites $invites, private CurrentHousehold $current)
    {
    }

    /** @return list<HouseholdInviteView> */
    public function provide(Operation $operation, array $uriVariables = [], array $context = []): array
    {
        return array_map(
            fn ($invite): HouseholdInviteView => HouseholdInviteView::from($invite, $this->invites->url($invite)),
            $this->invites->pending($this->current->household()),
        );
    }
}
