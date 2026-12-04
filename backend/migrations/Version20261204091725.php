<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261204091725 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Back office: admin accounts, and fixes to published pack recipes waiting for the next publish.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE admin (id UUID NOT NULL, password VARCHAR(255) NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, last_login_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, email VARCHAR(180) NOT NULL, name VARCHAR(100) NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_880E0D76E7927C74 ON admin (email)');
        $this->addSql('ALTER TABLE pack_recipe ADD corrections JSONB DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE admin');
        $this->addSql('ALTER TABLE pack_recipe DROP corrections');
    }
}
