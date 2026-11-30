<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261130072929 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Meals chosen for a week not planned yet: a plan is proposed (has a menu) once planned. Every plan so far was.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE meal_plan ADD proposed_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('UPDATE meal_plan SET proposed_at = created_at');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE meal_plan DROP proposed_at');
    }
}
