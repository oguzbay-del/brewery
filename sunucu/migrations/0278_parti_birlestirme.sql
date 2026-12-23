-- #1923 (karar K47): kaynak parti son hacmi başka partinin tankına geçince "birleştirildi" olarak
-- kapanır. Aşama `completed` kalır (yeni aşama değeri istemcileri kırar); bu sütun kapanışın
-- nedenini ve sıvının geçtiği partiyi tutar. Ölçüm, doluluk ve transfer kayıtları kaynak partide
-- kalır. Yabancı anahtar NO ACTION'dır: hedef parti, ona birleşen parti durdukça "kullanımda"
-- sayılır ve kalıcı silinmez (F2.1 karar 9; purge_expired_soft_deletes `kept` sayar).
SET LOCAL ROLE app_owner;

ALTER TABLE batches ADD COLUMN merged_into_batch_id uuid;

ALTER TABLE batches ADD CONSTRAINT batches_merged_into_check
    CHECK (merged_into_batch_id IS NULL
           OR (stage = 'completed' AND merged_into_batch_id <> id)) NOT VALID;
ALTER TABLE batches VALIDATE CONSTRAINT batches_merged_into_check;

ALTER TABLE batches ADD CONSTRAINT batches_merged_into_fkey
    FOREIGN KEY (workspace_id, merged_into_batch_id) REFERENCES batches (workspace_id, id) NOT VALID;
ALTER TABLE batches VALIDATE CONSTRAINT batches_merged_into_fkey;

CREATE INDEX batches_merged_into_idx ON batches (workspace_id, merged_into_batch_id)
    WHERE merged_into_batch_id IS NOT NULL;

RESET ROLE;
