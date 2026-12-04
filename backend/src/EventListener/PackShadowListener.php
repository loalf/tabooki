<?php

declare(strict_types=1);

namespace App\EventListener;

use App\Entity\Recipe;
use App\Library\Packs;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Event\PostFlushEventArgs;
use Doctrine\ORM\Events;

/**
 * A household that gets its own recipe from a link one of its packs also has sees its own, not
 * the pack's; deleting its own brings the pack's back (Packs::refreshShadows()).
 */
#[AsDoctrineListener(event: Events::onFlush)]
#[AsDoctrineListener(event: Events::postFlush)]
final class PackShadowListener
{
    /** @var array<string, true> households whose own recipes came or went */
    private array $households = [];

    public function onFlush(OnFlushEventArgs $args): void
    {
        $unitOfWork = $args->getObjectManager()->getUnitOfWork();
        foreach ([...$unitOfWork->getScheduledEntityInsertions(), ...$unitOfWork->getScheduledEntityDeletions()] as $entity) {
            if ($entity instanceof Recipe && null !== $entity->getSource() && !$entity->getHousehold()->isPack()) {
                $this->households[$entity->getHousehold()->getId()->toRfc4122()] = true;
            }
        }
    }

    public function postFlush(PostFlushEventArgs $args): void
    {
        if ([] === $this->households) {
            return;
        }
        $households = array_keys($this->households);
        $this->households = [];
        Packs::refreshShadowsWith($args->getObjectManager()->getConnection(), $households);
    }
}
