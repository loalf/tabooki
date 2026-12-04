<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\DeleteOperationInterface;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Library\Packs;
use App\Repository\PackRepository;
use App\Security\CurrentHousehold;

/**
 * Adds a pack to the household's library, or leaves it.
 *
 * @implements ProcessorInterface<mixed, null>
 */
final readonly class PackSubscriptionProcessor implements ProcessorInterface
{
    public function __construct(
        private PackRepository $packs,
        private Packs $library,
        private CurrentHousehold $current,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): null
    {
        $pack = PackProvider::find($this->packs, $uriVariables['id'] ?? null);
        if ($operation instanceof DeleteOperationInterface) {
            $this->library->leave($this->current->household(), $pack);
        } else {
            $this->library->subscribe($this->current->household(), $pack, $this->current->user());
        }

        return null;
    }
}
