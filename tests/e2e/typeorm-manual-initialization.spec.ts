import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ChildEntity,
  Column,
  DataSource,
  Entity,
  EntitySchema,
  PrimaryGeneratedColumn,
  Repository,
  TableInheritance,
  Tree,
  TreeChildren,
  TreeParent,
  TreeRepository,
} from 'typeorm';
import { getRepositoryToken, TypeOrmModule } from '../../lib';

@Entity('manual_unit')
@Tree('materialized-path')
@TableInheritance({ column: { type: 'varchar', name: 'type' } })
class Unit {
  @PrimaryGeneratedColumn()
  id: number;

  @TreeParent()
  parent: Unit;

  @TreeChildren()
  children: Unit[];
}

@ChildEntity()
class Team extends Unit {
  @Column({ nullable: true })
  name: string;
}

@Entity('manual_note')
class Note {
  @PrimaryGeneratedColumn()
  id: number;
}

interface Topic {
  id: number;
  parent?: Topic;
  children?: Topic[];
}

const TopicSchema = new EntitySchema<Topic>({
  name: 'ManualTopic',
  columns: {
    id: { type: Number, primary: true, generated: true },
  },
  relations: {
    parent: { type: 'many-to-one', target: 'ManualTopic', treeParent: true },
    children: {
      type: 'one-to-many',
      target: 'ManualTopic',
      treeChildren: true,
    },
  },
  trees: [{ type: 'materialized-path' }],
});

describe('TypeOrm (manual initialization)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          host: '0.0.0.0',
          port: 3306,
          username: 'root',
          password: 'root',
          database: 'test',
          synchronize: true,
          autoLoadEntities: true,
          manualInitialization: true,
        }),
        TypeOrmModule.forFeature([Unit, Team, Note, TopicSchema]),
      ],
    }).compile();

    app = module.createNestApplication();
    await app.init();
    await app.get(DataSource).initialize();
  });

  afterEach(async () => {
    await app.close();
  });

  it.each([
    { case: 'a tree entity class', entity: Unit },
    { case: 'a child of a tree entity', entity: Team },
    { case: 'a tree entity schema', entity: TopicSchema },
  ])('should inject a tree repository for $case', async ({ entity }) => {
    const repository = app.get<TreeRepository<any>>(getRepositoryToken(entity));
    expect(repository).toBeInstanceOf(TreeRepository);
    await expect(repository.findTrees()).resolves.toEqual([]);
  });

  it('should inject a regular repository for a non-tree entity', () => {
    const repository = app.get(getRepositoryToken(Note));
    expect(repository).toBeInstanceOf(Repository);
    expect(repository).not.toBeInstanceOf(TreeRepository);
  });
});
