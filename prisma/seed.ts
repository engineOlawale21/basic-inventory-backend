import * as dotenv from 'dotenv';
dotenv.config(); // This loads variables from your .env file

// Correct path for the generated Prisma client based on your schema.prisma
import { PrismaClient } from "../generated/prisma/client";
import fs from "fs";
import path from "path";


const prisma = new PrismaClient();

// Helper function to convert filename (e.g., "users.json") to Prisma client model name (e.g., "users")
// Based on your schema.prisma, all your model names are plural PascalCase (e.g., Users, Products).
// Prisma client access to these models will be in camelCase (e.g., prisma.users, prisma.products).
// So, the base filename already matches the camelCase client property.
function getPrismaModelName(fileName: string): string {
  const baseName = path.basename(fileName, path.extname(fileName));
  return baseName; // This will correctly return 'users', 'products', 'expenses', etc.
}

async function deleteAllData(orderedFileNames: string[]) {
  console.log("Starting data deletion...");
  // IMPORTANT: For deletion, we must process in reverse dependency order (children before parents)
  const reverseOrderedFileNames = [...orderedFileNames].reverse();

  console.log("Deletion order:", reverseOrderedFileNames.map(getPrismaModelName).join(', ')); // Added for debugging deletion order

  for (const fileName of reverseOrderedFileNames) {
    const modelName = getPrismaModelName(fileName);
    const model = (prisma as any)[modelName]; // Dynamically access the Prisma model client

    if (model && typeof model.deleteMany === 'function') {
      try {
        console.log(`Attempting to clear data from ${modelName}...`); // Added for debugging
        await model.deleteMany({});
        console.log(`Successfully cleared data from ${modelName}`);
      } catch (error: any) { // Catch as 'any' for better error access (e.g., error.meta)
        if (error.code === 'P2003' || error.code === '23503') { // P2003 is Prisma's FK violation code
          console.error(
            `Foreign Key Constraint Violation: Failed to clear ${modelName} (derived from ${fileName}).\n` +
            `Constraint: ${error.meta?.constraint || 'Unknown'}.\n` +
            `This usually means a child table was not cleared first. Please check your 'orderedFileNames' array for the correct deletion order (children before parents).`
          );
        } else {
          console.error(`An unexpected error occurred while clearing ${modelName} (derived from ${fileName}):`, error);
        }
        // Re-throw the error to stop the seeding process on deletion failure,
        // as a corrupted state (due to failed deletion) would lead to seeding issues.
        throw error;
      }
    } else {
      console.warn( // Changed from error to warn, as some models might not have deleteMany if not table-backed
        `Warning: Model "${modelName}" (derived from ${fileName}) not found on Prisma client or does not have deleteMany method. Skipping deletion for this model.`
      );
    }
  }
  console.log("Data deletion complete.");
}

async function main() {
  const dataDirectory = path.join(__dirname, "seedData");

  // Order of seeding is crucial due to foreign key dependencies (parents first, then children)
  const orderedFileNames = [
    "users.json",           // No outgoing FKs
    "products.json",        // Parent for Sales and Purchases
    "expenses.json",        // No outgoing FKs
    "sales.json",           // Child of Products
    "purchases.json",       // Child of Products
    "expenseSummary.json",  // Parent for ExpenseByCategory
    "salesSummary.json",    // No outgoing FKs
    "purchaseSummary.json", // No outgoing FKs
    "expenseByCategory.json", // Child of ExpenseSummary
  ];


  // Execute deletion using the reversed order implicitly handled by deleteAllData
  await deleteAllData(orderedFileNames);
  console.log("Starting data seeding...");


  for (const fileName of orderedFileNames) { // Seeding loop processes in the correct parent-to-child order
    const filePath = path.join(dataDirectory, fileName);
    let jsonData: any[];
    try {
      jsonData = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    } catch (error) {
      console.error(`Error reading or parsing ${fileName}:`, error);
      continue; // Skip to the next file if reading/parsing fails
    }

    const modelName = getPrismaModelName(fileName);
    const model = (prisma as any)[modelName]; // Access client dynamically

    if (!model || typeof model.create !== 'function') {
      console.error(`Error: No Prisma model client "${modelName}" matches the file name: ${fileName} or it does not have a create method. Skipping seeding for this model.`);
      continue; // Skip if model is not found or create method is missing
    }

    console.log(`Seeding ${modelName} with data from ${fileName}...`);
    for (const data of jsonData) {
      try {
        // CORRECTED: 'data' property should be the actual data object from JSON
        await model.create({
          data: data, // <--- THIS WAS THE MAIN SEEDING BUG: Changed from 'data: modelName' to 'data: data'
        });
      } catch (error) {
        console.error(`Error seeding data for ${modelName} from ${fileName} with data:`, data, error);
        // It's generally best to stop if a seeding error occurs to prevent partial/corrupt data
        throw error; // Re-throw the error to stop the main() function
      }
    }

    console.log(`Finished seeding ${modelName} with data from ${fileName}.`);
  }
  console.log("Data seeding complete!");
}

main()
  .catch((e) => {
    console.error("\nAn error occurred during the seeding process:", e);
    // Log the full error object for detailed debugging
    if (e.meta) {
      console.error("Prisma Error Meta:", e.meta);
    }
    process.exit(1); // Exit with a non-zero code to indicate an error
  })
  .finally(async () => {
    await prisma.$disconnect();
    console.log("Prisma client disconnected.");
  });