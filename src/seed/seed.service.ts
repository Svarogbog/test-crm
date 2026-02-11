import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { faker } from '@faker-js/faker';
import { v4 as uuidv4 } from 'uuid';
import { User, UserDocument } from '../users/schemas/user.schema';

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);
  private readonly TOTAL_USERS = 2_000_000;
  private readonly BATCH_SIZE = 10_000;

  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async seed() {
    const count = await this.userModel.estimatedDocumentCount().exec();
    if (count > 0) {
      this.logger.log(`Database already has ${count} users, skipping seed.`);
      return;
    }

    this.logger.log(`Seeding ${this.TOTAL_USERS} users...`);
    const start = Date.now();

    for (let i = 0; i < this.TOTAL_USERS; i += this.BATCH_SIZE) {
      const batch = Array.from({ length: this.BATCH_SIZE }, (_, j) => ({
        _id: uuidv4(),
        name: faker.person.fullName(),
        email: faker.internet.email() + `${i + j}`,
        phone: faker.phone.number(),
        birthDate: faker.date.birthdate({ min: 18, max: 80, mode: 'age' }),
      }));

      await this.userModel.insertMany(batch, { ordered: false });

      const inserted = i + this.BATCH_SIZE;
      this.logger.log(
        `Inserted ${inserted} / ${this.TOTAL_USERS} (${((inserted / this.TOTAL_USERS) * 100).toFixed(1)}%)`,
      );
    }

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    this.logger.log(`Seeding complete. ${this.TOTAL_USERS} users inserted in ${elapsed}s.`);
  }
}
