<?php

declare(strict_types=1);

namespace App\Dto;

use Symfony\Component\Serializer\Attribute\Groups;

/** Someone in a household, as the account sheet shows them ("Ana y Leo"). */
final class HouseholdMember
{
    public function __construct(
        #[Groups(['me:read'])]
        public string $id,
        #[Groups(['me:read'])]
        public string $displayName,
    ) {
    }
}
