<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128083806 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Phone app sign-in: one token per signed-in phone';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE app_session (id UUID NOT NULL, token_hash VARCHAR(64) NOT NULL, name VARCHAR(60) NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, last_used_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, user_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_3D195599B3BC57DA ON app_session (token_hash)');
        $this->addSql('CREATE INDEX IDX_3D195599A76ED395 ON app_session (user_id)');
        $this->addSql('ALTER TABLE app_session ADD CONSTRAINT FK_3D195599A76ED395 FOREIGN KEY (user_id) REFERENCES "user" (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('ALTER TABLE app_session DROP CONSTRAINT FK_3D195599A76ED395');
        $this->addSql('DROP TABLE app_session');
    }
}
