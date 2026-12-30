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

@Entity()
@Tree('materialized-path')
class Folder {
  @PrimaryGeneratedColumn()
  id: number;

  @TreeParent()
  parent: Folder;

  @TreeChildren()
  children: Folder[];
}

@Entity()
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

abstract class NamedUnit extends Unit {}

@ChildEntity()
class Squad extends NamedUnit {}

@Entity()
@TableInheritance({ column: { type: 'varchar', name: 'type' } })
class Item {
  @PrimaryGeneratedColumn()
  id: number;
}

@ChildEntity()
@Tree('materialized-path')
class Section extends Item {
  @TreeParent()
  parent: Section;

  @TreeChildren()
  children: Section[];
}

@ChildEntity()
class Chapter extends Section {}

@Entity()
class File {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;
}

interface Category {
  id: number;
  name: string;
  parent?: Category;
  children?: Category[];
}

const CategorySchema = new EntitySchema<Category>({
  name: 'Category',
  columns: {
    id: { type: Number, primary: true, generated: true },
    name: { type: String },
  },
  relations: {
    parent: { type: 'many-to-one', target: 'Category', treeParent: true },
    children: { type: 'one-to-many', target: 'Category', treeChildren: true },
  },
  trees: [{ type: 'materialized-path' }],
});

class Tag {
  id: number;
  name: string;
  parent?: Tag;
  children?: Tag[];
}

const TagSchema = new EntitySchema<Tag>({
  name: 'Tag',
  target: Tag,
  columns: {
    id: { type: Number, primary: true, generated: true },
    name: { type: String },
  },
  relations: {
    parent: { type: 'many-to-one', target: 'Tag', treeParent: true },
    children: { type: 'one-to-many', target: 'Tag', treeChildren: true },
  },
  trees: [{ type: 'materialized-path' }],
});

describe.each([
  { manualInitialization: false },
  { manualInitialization: true },
])('TypeOrm (tree repositories) with %o', ({ manualInitialization }) => {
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
          manualInitialization,
          retryAttempts: 2,
          retryDelay: 1000,
        }),
        TypeOrmModule.forFeature([
          Folder,
          Unit,
          Team,
          Squad,
          Item,
          Section,
          Chapter,
          File,
          CategorySchema,
          TagSchema,
        ]),
      ],
    }).compile();

    app = module.createNestApplication();
    await app.init();
    if (manualInitialization) {
      await app.get(DataSource).initialize();
    }
  });

  afterEach(async () => {
    await app.close();
  });

  it('should inject a tree repository for a tree entity class', () => {
    expect(app.get(getRepositoryToken(Folder))).toBeInstanceOf(TreeRepository);
  });

  it('should inject a tree repository for a child of a tree entity', async () => {
    const repository = app.get<TreeRepository<Team>>(getRepositoryToken(Team));
    expect(repository).toBeInstanceOf(TreeRepository);
    await expect(repository.findTrees()).resolves.toEqual([]);
  });

  it('should inject a tree repository for a child with a plain class in between', async () => {
    const repository = app.get<TreeRepository<Squad>>(
      getRepositoryToken(Squad),
    );
    expect(repository).toBeInstanceOf(TreeRepository);
    await expect(repository.findTrees()).resolves.toEqual([]);
  });

  it('should inject a regular repository for a child of a tree entity that is not the root', () => {
    expect(app.get(getRepositoryToken(Section))).toBeInstanceOf(TreeRepository);
    expect(app.get(getRepositoryToken(Chapter))).not.toBeInstanceOf(
      TreeRepository,
    );
  });

  it('should inject a tree repository for a tree entity schema', async () => {
    const repository = app.get<TreeRepository<Category>>(
      getRepositoryToken(CategorySchema),
    );
    expect(repository).toBeInstanceOf(TreeRepository);
    await expect(repository.findTrees()).resolves.toEqual([]);
  });

  it('should inject a tree repository for a tree entity schema with a target class', async () => {
    const repository = app.get<TreeRepository<Tag>>(
      getRepositoryToken(TagSchema),
    );
    expect(repository).toBeInstanceOf(TreeRepository);
    await expect(repository.findTrees()).resolves.toEqual([]);
  });

  it('should inject a regular repository for a non-tree entity', () => {
    const repository = app.get(getRepositoryToken(File));
    expect(repository).toBeInstanceOf(Repository);
    expect(repository).not.toBeInstanceOf(TreeRepository);
  });
});
