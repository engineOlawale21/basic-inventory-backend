"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv = __importStar(require("dotenv"));
dotenv.config(); // This loads variables from your .env file
// Correct path for the generated Prisma client based on your schema.prisma
const client_1 = require("../generated/prisma/client");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const prisma = new client_1.PrismaClient();
// Helper function to convert filename (e.g., "users.json") to Prisma client model name (e.g., "users")
// Based on your schema.prisma, all your model names are plural PascalCase (e.g., Users, Products).
// Prisma client access to these models will be in camelCase (e.g., prisma.users, prisma.products).
// So, the base filename already matches the camelCase client property.
function getPrismaModelName(fileName) {
    const baseName = path_1.default.basename(fileName, path_1.default.extname(fileName));
    return baseName; // This will correctly return 'users', 'products', 'expenses', etc.
}
function deleteAllData(orderedFileNames) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        console.log("Starting data deletion...");
        // IMPORTANT: For deletion, we must process in reverse dependency order (children before parents)
        const reverseOrderedFileNames = [...orderedFileNames].reverse();
        console.log("Deletion order:", reverseOrderedFileNames.map(getPrismaModelName).join(', ')); // Added for debugging deletion order
        for (const fileName of reverseOrderedFileNames) {
            const modelName = getPrismaModelName(fileName);
            const model = prisma[modelName]; // Dynamically access the Prisma model client
            if (model && typeof model.deleteMany === 'function') {
                try {
                    console.log(`Attempting to clear data from ${modelName}...`); // Added for debugging
                    yield model.deleteMany({});
                    console.log(`Successfully cleared data from ${modelName}`);
                }
                catch (error) { // Catch as 'any' for better error access (e.g., error.meta)
                    if (error.code === 'P2003' || error.code === '23503') { // P2003 is Prisma's FK violation code
                        console.error(`Foreign Key Constraint Violation: Failed to clear ${modelName} (derived from ${fileName}).\n` +
                            `Constraint: ${((_a = error.meta) === null || _a === void 0 ? void 0 : _a.constraint) || 'Unknown'}.\n` +
                            `This usually means a child table was not cleared first. Please check your 'orderedFileNames' array for the correct deletion order (children before parents).`);
                    }
                    else {
                        console.error(`An unexpected error occurred while clearing ${modelName} (derived from ${fileName}):`, error);
                    }
                    // Re-throw the error to stop the seeding process on deletion failure,
                    // as a corrupted state (due to failed deletion) would lead to seeding issues.
                    throw error;
                }
            }
            else {
                console.warn(// Changed from error to warn, as some models might not have deleteMany if not table-backed
                `Warning: Model "${modelName}" (derived from ${fileName}) not found on Prisma client or does not have deleteMany method. Skipping deletion for this model.`);
            }
        }
        console.log("Data deletion complete.");
    });
}
function main() {
    return __awaiter(this, void 0, void 0, function* () {
        const dataDirectory = path_1.default.join(__dirname, "seedData");
        // Order of seeding is crucial due to foreign key dependencies (parents first, then children)
        const orderedFileNames = [
            "users.json", // No outgoing FKs
            "products.json", // Parent for Sales and Purchases
            "expenses.json", // No outgoing FKs
            "sales.json", // Child of Products
            "purchases.json", // Child of Products
            "expenseSummary.json", // Parent for ExpenseByCategory
            "salesSummary.json", // No outgoing FKs
            "purchaseSummary.json", // No outgoing FKs
            "expenseByCategory.json", // Child of ExpenseSummary
        ];
        // Execute deletion using the reversed order implicitly handled by deleteAllData
        yield deleteAllData(orderedFileNames);
        console.log("Starting data seeding...");
        for (const fileName of orderedFileNames) { // Seeding loop processes in the correct parent-to-child order
            const filePath = path_1.default.join(dataDirectory, fileName);
            let jsonData;
            try {
                jsonData = JSON.parse(fs_1.default.readFileSync(filePath, "utf-8"));
            }
            catch (error) {
                console.error(`Error reading or parsing ${fileName}:`, error);
                continue; // Skip to the next file if reading/parsing fails
            }
            const modelName = getPrismaModelName(fileName);
            const model = prisma[modelName]; // Access client dynamically
            if (!model || typeof model.create !== 'function') {
                console.error(`Error: No Prisma model client "${modelName}" matches the file name: ${fileName} or it does not have a create method. Skipping seeding for this model.`);
                continue; // Skip if model is not found or create method is missing
            }
            console.log(`Seeding ${modelName} with data from ${fileName}...`);
            for (const data of jsonData) {
                try {
                    // CORRECTED: 'data' property should be the actual data object from JSON
                    yield model.create({
                        data: data, // <--- THIS WAS THE MAIN SEEDING BUG: Changed from 'data: modelName' to 'data: data'
                    });
                }
                catch (error) {
                    console.error(`Error seeding data for ${modelName} from ${fileName} with data:`, data, error);
                    // It's generally best to stop if a seeding error occurs to prevent partial/corrupt data
                    throw error; // Re-throw the error to stop the main() function
                }
            }
            console.log(`Finished seeding ${modelName} with data from ${fileName}.`);
        }
        console.log("Data seeding complete!");
    });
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
    .finally(() => __awaiter(void 0, void 0, void 0, function* () {
    yield prisma.$disconnect();
    console.log("Prisma client disconnected.");
}));
