-- Dedicated synthetic accounts for the owner to exercise cross-device training.
insert into practice_accounts(id,role,name,phone,password_hash,approved,supervisor,captain) values
('e8869042-1bc9-450d-9b66-c84f3376b0ad','supervisor','مشرفة التجربة','0000000101','0e8fcb5002e5b72e6df35aec24b5416e:23aa5fa1791e6de7ddcb0e587d6a4d5ad6e0c5ed4fdbd071704c541a69cd0157',true,null,null),
('ffacc426-eeb3-46df-a635-d6277df9321b','captain','كابتن التجربة','0000000102','83372ada7b8590031480fc5e2fec422a:7a201303e725bee0843bfed235b75423dea9d8582b80b2a36730345dd6c325e1',true,null,null),
('9adcd8fb-f44d-4cc9-bdb5-75c91150f921','marketer','مسوّقة التجربة','0000000103','aa85860141a298ba6ff0d43923c463c5:9982d95b9c85dee3ad244eb6d803c12bd642a9c93344da43e5d264d323cbb851',false,'e8869042-1bc9-450d-9b66-c84f3376b0ad','ffacc426-eeb3-46df-a635-d6277df9321b'),
('879f3075-3bc8-4ca0-8ba9-82f061bf9c1c','manager','مديرة المبيعات التجريبية','0000000104','54e53b626ddaf4cdc94965731201558f:8718d30d8e25af1c1b889ac702838074aadcdc7c25d2be910947f192a8457856',true,null,null);
