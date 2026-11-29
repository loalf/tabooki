<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129072219 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Drop the iPhone Shortcut keys: saving from the phone is gone for now.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE share_token DROP CONSTRAINT fk_d6594dd6a76ed395');
        $this->addSql('DROP TABLE share_token');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('CREATE TABLE share_token (id UUID NOT NULL, token_hash VARCHAR(64) NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, last_used_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, name VARCHAR(60) NOT NULL, user_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX uniq_d6594dd6b3bc57da ON share_token (token_hash)');
        $this->addSql('CREATE INDEX idx_d6594dd6a76ed395 ON share_token (user_id)');
        $this->addSql('ALTER TABLE share_token ADD CONSTRAINT fk_d6594dd6a76ed395 FOREIGN KEY (user_id) REFERENCES "user" (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
    }
}
